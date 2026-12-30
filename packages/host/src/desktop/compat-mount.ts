import {
  AlignItems,
  AlignSelf,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  HostVisibility,
  JustifyContent,
  PositionType,
  StyleProp,
  StyleUnit,
  TransformProp,
  f32ToU32,
  type NodeId,
  type Rect,
} from '@ns-experiment/kernel';
import {
  DesktopActivityProp,
  DesktopImageProp,
  DesktopInputProp,
  DesktopLayoutOpcode,
  DesktopProgressProp,
  DesktopScrollProp,
  DesktopSliderProp,
  DesktopStyleProp,
  DesktopSwitchProp,
  DesktopTextProp,
  DesktopViewProp,
  DesktopWidgetOpcode,
  parseDesktopColorRgba,
  parseDesktopDim,
  parseDesktopEdgePx,
} from './protocol.js';
import {
  createDesktopRuntime,
  type DesktopHostDescriptor,
  type DesktopHostEvent,
  type DesktopRuntime,
  type DesktopRuntimeStats,
  type DesktopWindowOptions,
} from './runtime.js';

export interface DesktopCompatMountOptions extends DesktopWindowOptions {
  runtime?: DesktopRuntime;
  onFrameStats?: (stats: DesktopRuntimeStats) => void;
  onResize?: (width: number, height: number) => void;
  onClose?: () => void;
}

export interface DesktopCompatAppHandle {
  readonly runtime: DesktopRuntime;
  readonly rootView: unknown;
  syncNow(): DesktopRuntimeStats;
  scheduleSync(): void;
  setRootView(nextRoot: unknown): void;
  setDarkMode(dark: boolean): void;
  setTitle(title: string): void;
  captureScreenshot(pngPath: string): void;
  clickView(view: unknown): boolean;
  getViewRect(view: unknown): Rect | null;
  getStats(): DesktopRuntimeStats;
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
  right?: unknown;
  bottom?: unknown;
  // Web / CSS Grid & Mason v2 layout props
  display?: string;
  position?: string;
  aspectRatio?: number;
  gridTemplateColumns?: string;
  gridTemplateRows?: string;
  gridAutoColumns?: string;
  gridAutoRows?: string;
  gridAutoFlow?: string;
  gridColumn?: string | number;
  gridRow?: string | number;
  gridColumnStart?: string | number;
  gridColumnEnd?: string | number;
  gridRowStart?: string | number;
  gridRowEnd?: string | number;
  alignContent?: string;
  justifyItems?: string;
  justifySelf?: string;
  // Mason v2.1 full Web CSS props
  cssText?: string;
  gridTemplateAreas?: string;
  gridArea?: string;
  direction?: string;
  writingMode?: string;
  zIndex?: number | string;
  background?: string;
  backgroundImage?: string;
  boxShadow?: string;
  textShadow?: string;
  filter?: string;
  backdropFilter?: string;
  clipPath?: string;
  transform?: string;
  transformOrigin?: string;
  border?: string;
  borderStyle?: string;
  borderTopStyle?: string;
  borderRightStyle?: string;
  borderBottomStyle?: string;
  borderLeftStyle?: string;
  borderRadius?: string | number;
  lineHeight?: number | string;
  letterSpacing?: number | string;
  wordSpacing?: number | string;
  textDecoration?: string;
  textDecorationLine?: string;
  textDecorationStyle?: string;
  textDecorationColor?: string;
  textDecorationThickness?: number | string;
  textTransform?: string;
  textOverflow?: string;
  whiteSpace?: string;
  lineClamp?: number;
  textIndent?: number | string;
  caretColor?: string;
  fontVariantNumeric?: string;
  objectFit?: string;
  objectPosition?: string;
  pointerEvents?: string;
  cursor?: string;
  mixBlendMode?: string;
  overflow?: string;
  overflowX?: string;
  overflowY?: string;
  style?: Record<string, unknown>;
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
      return DesktopWidgetOpcode.CONTENT_VIEW;
    case 'StackLayout':
      return DesktopWidgetOpcode.STACK_LAYOUT;
    case 'GridLayout':
      return DesktopWidgetOpcode.GRID_LAYOUT;
    case 'FlexboxLayout':
      return DesktopWidgetOpcode.FLEXBOX_LAYOUT;
    case 'DockLayout':
      return DesktopWidgetOpcode.DOCK_LAYOUT;
    case 'WrapLayout':
      return DesktopWidgetOpcode.WRAP_LAYOUT;
    case 'AbsoluteLayout':
      return DesktopWidgetOpcode.ABSOLUTE_LAYOUT;
    case 'ScrollView':
      return DesktopWidgetOpcode.SCROLL_VIEW;
    case 'Label':
      return DesktopWidgetOpcode.LABEL;
    case 'Button':
      return DesktopWidgetOpcode.STD_BUTTON;
    case 'Image':
      return DesktopWidgetOpcode.STD_IMAGE;
    case 'TextField':
      return DesktopWidgetOpcode.TEXT_FIELD;
    case 'TextView':
      return DesktopWidgetOpcode.TEXT_VIEW;
    case 'Switch':
      return DesktopWidgetOpcode.STD_SWITCH;
    case 'Slider':
      return DesktopWidgetOpcode.STD_SLIDER;
    case 'Progress':
      return DesktopWidgetOpcode.STD_PROGRESS;
    case 'ActivityIndicator':
      return DesktopWidgetOpcode.STD_ACTIVITY_INDICATOR;
    case 'SearchBar':
      return DesktopWidgetOpcode.SEARCH_BAR;
    default:
      return typeof view._widgetOpcode === 'number' ? view._widgetOpcode : DesktopWidgetOpcode.VIEW;
  }
}

function mapDisplay(v: string | undefined): number | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (s === 'grid') return DisplayMode.GRID;
  if (s === 'flex') return DisplayMode.FLEX;
  if (s === 'block') return DisplayMode.BLOCK;
  if (s === 'none') return DisplayMode.NONE;
  return null;
}

function mapPosition(v: string | undefined): number {
  const s = (v ?? '').trim().toLowerCase();
  return s === 'absolute' ? PositionType.ABSOLUTE : PositionType.RELATIVE;
}

function mapAlignContent(v: string | undefined): number | null {
  if (!v) return null;
  switch (v.trim().toLowerCase()) {
    case 'stretch':
      return 0;
    case 'flex-start':
      return 1;
    case 'flex-end':
      return 2;
    case 'center':
      return 3;
    case 'space-between':
      return 4;
    case 'space-around':
      return 5;
    case 'space-evenly':
      return 6;
    case 'start':
      return 7;
    case 'end':
      return 8;
    default:
      return null;
  }
}

function mapJustifyItems(v: string | undefined): number | null {
  if (!v) return null;
  switch (v.trim().toLowerCase()) {
    case 'stretch':
      return 0;
    case 'flex-start':
      return 1;
    case 'flex-end':
      return 2;
    case 'center':
      return 3;
    case 'baseline':
      return 4;
    case 'start':
      return 5;
    case 'end':
      return 6;
    default:
      return null;
  }
}

function mapJustifySelf(v: string | undefined): number | null {
  if (!v) return null;
  switch (v.trim().toLowerCase()) {
    case 'auto':
      return 0;
    case 'stretch':
      return 1;
    case 'flex-start':
      return 2;
    case 'flex-end':
      return 3;
    case 'center':
      return 4;
    case 'baseline':
      return 5;
    case 'start':
      return 6;
    case 'end':
      return 7;
    default:
      return null;
  }
}

function readWebProp<T = unknown>(view: CompatViewNode, key: keyof CompatViewNode): T | undefined {
  const direct = view[key];
  if (direct !== undefined) return direct as T;
  const fromStyle = view.style?.[key as string];
  return fromStyle as T | undefined;
}

const CSS_EXPR_RE = /(?:calc|clamp|min|max)\s*\(|\d(?:vw|vh|vmin|vmax|rem|em|pt|pc|in|cm|mm)\b/i;

function isCssExprValue(raw: unknown): raw is string {
  return typeof raw === 'string' && CSS_EXPR_RE.test(raw);
}

const WEB_CSS_PROP_MAP: ReadonlyArray<readonly [string, string, boolean?]> = [
  // Logical & flow props
  ['marginInline', 'margin-inline', true],
  ['marginInlineStart', 'margin-inline-start', true],
  ['marginInlineEnd', 'margin-inline-end', true],
  ['marginBlock', 'margin-block', true],
  ['marginBlockStart', 'margin-block-start', true],
  ['marginBlockEnd', 'margin-block-end', true],
  ['paddingInline', 'padding-inline', true],
  ['paddingInlineStart', 'padding-inline-start', true],
  ['paddingInlineEnd', 'padding-inline-end', true],
  ['paddingBlock', 'padding-block', true],
  ['paddingBlockStart', 'padding-block-start', true],
  ['paddingBlockEnd', 'padding-block-end', true],
  ['inlineSize', 'inline-size', true],
  ['blockSize', 'block-size', true],
  ['minInlineSize', 'min-inline-size', true],
  ['maxInlineSize', 'max-inline-size', true],
  ['minBlockSize', 'min-block-size', true],
  ['maxBlockSize', 'max-block-size', true],
  ['inset', 'inset', true],
  ['insetInline', 'inset-inline', true],
  ['insetInlineStart', 'inset-inline-start', true],
  ['insetInlineEnd', 'inset-inline-end', true],
  ['insetBlock', 'inset-block', true],
  ['insetBlockStart', 'inset-block-start', true],
  ['insetBlockEnd', 'inset-block-end', true],
  ['borderInline', 'border-inline'],
  ['borderInlineStart', 'border-inline-start'],
  ['borderInlineEnd', 'border-inline-end'],
  ['borderBlock', 'border-block'],
  ['borderBlockStart', 'border-block-start'],
  ['borderBlockEnd', 'border-block-end'],
  ['placeItems', 'place-items'],
  ['placeSelf', 'place-self'],
  ['placeContent', 'place-content'],
  ['boxSizing', 'box-sizing'],
  ['overflow', 'overflow'],
  ['overflowX', 'overflow-x'],
  ['overflowY', 'overflow-y'],
  // Visual props
  ['background', 'background'],
  ['backgroundImage', 'background-image'],
  ['backgroundClip', 'background-clip'],
  ['backgroundSize', 'background-size'],
  ['boxShadow', 'box-shadow'],
  ['textShadow', 'text-shadow'],
  ['filter', 'filter'],
  ['backdropFilter', 'backdrop-filter'],
  ['clipPath', 'clip-path'],
  ['transform', 'transform'],
  ['transformOrigin', 'transform-origin'],
  ['border', 'border'],
  ['borderTop', 'border-top'],
  ['borderRight', 'border-right'],
  ['borderBottom', 'border-bottom'],
  ['borderLeft', 'border-left'],
  ['borderStyle', 'border-style'],
  ['borderTopStyle', 'border-top-style'],
  ['borderRightStyle', 'border-right-style'],
  ['borderBottomStyle', 'border-bottom-style'],
  ['borderLeftStyle', 'border-left-style'],
  ['zIndex', 'z-index'],
  // Web typography
  ['lineHeight', 'line-height'],
  ['letterSpacing', 'letter-spacing', true],
  ['wordSpacing', 'word-spacing', true],
  ['textDecoration', 'text-decoration'],
  ['textDecorationLine', 'text-decoration-line'],
  ['textDecorationStyle', 'text-decoration-style'],
  ['textDecorationColor', 'text-decoration-color'],
  ['textDecorationThickness', 'text-decoration-thickness', true],
  ['textTransform', 'text-transform'],
  ['textOverflow', 'text-overflow'],
  ['whiteSpace', 'white-space'],
  ['lineClamp', '-webkit-line-clamp'],
  ['textIndent', 'text-indent', true],
  ['caretColor', 'caret-color'],
  ['fontVariantNumeric', 'font-variant-numeric'],
  // Replaced / interaction / blending
  ['objectFit', 'object-fit'],
  ['objectPosition', 'object-position'],
  ['pointerEvents', 'pointer-events'],
  ['cursor', 'cursor'],
  ['mixBlendMode', 'mix-blend-mode'],
];

const COMPAT_PROP_KEY_SUFFIX = ':propertyKey';

function readCompatSymbolProps(view: CompatViewNode): Map<string, unknown> | null {
  const syms = Object.getOwnPropertySymbols(view);
  if (syms.length === 0) return null;
  let map: Map<string, unknown> | null = null;
  const rec = view as unknown as Record<symbol, unknown>;
  for (let i = 0; i < syms.length; i++) {
    const sym = syms[i]!;
    const desc = sym.description;
    if (desc && desc.endsWith(COMPAT_PROP_KEY_SUFFIX)) {
      const propName = desc.slice(0, -COMPAT_PROP_KEY_SUFFIX.length);
      if (map === null) map = new Map();
      map.set(propName, rec[sym]);
    }
  }
  return map;
}

function readOwnOrStyleProp(
  view: CompatViewNode,
  key: string,
  symProps?: Map<string, unknown> | null,
): unknown {
  if (Object.prototype.hasOwnProperty.call(view, key)) {
    return (view as Record<string, unknown>)[key];
  }
  if (symProps && symProps.has(key)) {
    return symProps.get(key);
  }
  const st = view.style as Record<string, unknown> | undefined;
  if (st && Object.prototype.hasOwnProperty.call(st, key)) {
    return st[key];
  }
  return undefined;
}

function collectWebCssBlock(
  view: CompatViewNode,
  hadCssBlock: boolean,
  symProps?: Map<string, unknown> | null,
): string {
  const parts: string[] = [];

  const dir = readOwnOrStyleProp(view, 'direction', symProps);
  if (typeof dir === 'string' && dir.trim() && (hadCssBlock || dir.trim().toLowerCase() !== 'ltr')) {
    parts.push(`direction: ${dir.trim()}`);
  }
  const wm = readOwnOrStyleProp(view, 'writingMode', symProps);
  if (typeof wm === 'string' && wm.trim() && (hadCssBlock || wm.trim().toLowerCase() !== 'horizontal-tb')) {
    parts.push(`writing-mode: ${wm.trim()}`);
  }

  // Forward CSS calc()/clamp()/vw/rem dimension strings into Rust CSS evaluator
  const exprDims: ReadonlyArray<readonly [keyof CompatViewNode, string]> = [
    ['width', 'width'],
    ['height', 'height'],
    ['minWidth', 'min-width'],
    ['minHeight', 'min-height'],
    ['maxWidth', 'max-width'],
    ['maxHeight', 'max-height'],
  ];
  for (const [key, cssName] of exprDims) {
    const val = view[key];
    if (isCssExprValue(val)) {
      parts.push(`${cssName}: ${val.trim()}`);
    }
  }

  // Forward CSS multi-corner / elliptical / percent border-radius strings
  const rawBorderRadius = readOwnOrStyleProp(view, 'borderRadius', symProps);
  if (
    typeof rawBorderRadius === 'string' &&
    (/[%/\s]/.test(rawBorderRadius.trim()) || isCssExprValue(rawBorderRadius))
  ) {
    parts.push(`border-radius: ${rawBorderRadius.trim()}`);
  }

  for (const [jsKey, cssName, appendPxIfNumber] of WEB_CSS_PROP_MAP) {
    const val = readOwnOrStyleProp(view, jsKey, symProps);
    if (val === undefined || val === null || val === '') continue;
    if (typeof val === 'number') {
      if (!Number.isFinite(val)) continue;
      if (appendPxIfNumber) {
        parts.push(`${cssName}: ${val}px`);
      } else {
        parts.push(`${cssName}: ${val}`);
      }
    } else if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) continue;
      parts.push(`${cssName}: ${trimmed}`);
    }
  }

  // Append explicit cssText LAST so inline CSS declarations always take precedence
  const rawCssText = readWebProp<string>(view, 'cssText');
  if (typeof rawCssText === 'string' && rawCssText.trim()) {
    parts.push(rawCssText.trim().replace(/;+$/, ''));
  }

  return parts.join('; ');
}

function mapDirection(v: string | undefined): number | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (s === 'rtl') return 1;
  if (s === 'ltr') return 0;
  return null;
}

function mapWritingMode(v: string | undefined): number | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (s === 'horizontal-tb') return 0;
  if (s === 'vertical-rl') return 1;
  if (s === 'vertical-lr') return 2;
  return null;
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
 * Shared SAB encoder & event router mounting a `@ns-experiment/compat` view tree onto
 * any desktop native host implementing the shared C++17 desktop engine.
 */
export function mountDesktopCompatRoot(
  descriptor: DesktopHostDescriptor,
  initialRootView: unknown,
  options: DesktopCompatMountOptions = {},
): DesktopCompatAppHandle {
  const ownsRuntime = !options.runtime;
  const runtime = options.runtime ?? createDesktopRuntime(descriptor, options);
  const producer = runtime.producer;

  let rootView = initialRootView as CompatViewNode;
  let darkMode = options.darkMode ?? true;
  let syncScheduled = false;
  let closed = false;

  const viewToState = new Map<CompatViewNode, SyncedState>();
  const nodeIdToView = new Map<NodeId, CompatViewNode>();
  let mountedRootId: NodeId = 0 as NodeId;

  const isLinux = descriptor.platform === 'linux';
  const darkTextFallback = parseDesktopColorRgba(descriptor.defaultDarkTextColor, 0xf3f4f6ff);
  const lightTextFallback = parseDesktopColorRgba(
    descriptor.defaultLightTextColor,
    isLinux ? 0x1e1e24ff : 0x111827ff,
  );
  const darkAccentFallback = parseDesktopColorRgba(
    descriptor.defaultDarkAccentColor,
    isLinux ? 0x3584e4ff : 0x0078d4ff,
  );
  const lightAccentFallback = parseDesktopColorRgba(
    descriptor.defaultLightAccentColor,
    isLinux ? 0x1c71d8ff : 0x0078d4ff,
  );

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
      if (isCssExprValue(raw)) return; // Evaluated natively by Rust CSS block (0x25)
      const d = parseDesktopDim(raw);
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
    const mT = parseDesktopEdgePx(view.marginTop);
    const mR = parseDesktopEdgePx(view.marginRight);
    const mB = parseDesktopEdgePx(view.marginBottom);
    const mL = parseDesktopEdgePx(view.marginLeft);
    setIfChanged(st, 'mT', mT, () => producer.setStyleEdgesF32(id, StyleProp.MARGIN, mT, EdgeMask.TOP), 0);
    setIfChanged(st, 'mR', mR, () => producer.setStyleEdgesF32(id, StyleProp.MARGIN, mR, EdgeMask.RIGHT), 0);
    setIfChanged(st, 'mB', mB, () => producer.setStyleEdgesF32(id, StyleProp.MARGIN, mB, EdgeMask.BOTTOM), 0);
    setIfChanged(st, 'mL', mL, () => producer.setStyleEdgesF32(id, StyleProp.MARGIN, mL, EdgeMask.LEFT), 0);

    const pT = parseDesktopEdgePx(view.paddingTop);
    const pR = parseDesktopEdgePx(view.paddingRight);
    const pB = parseDesktopEdgePx(view.paddingBottom);
    const pL = parseDesktopEdgePx(view.paddingLeft);
    setIfChanged(st, 'pT', pT, () => producer.setStyleEdgesF32(id, StyleProp.PADDING, pT, EdgeMask.TOP), 0);
    setIfChanged(st, 'pR', pR, () => producer.setStyleEdgesF32(id, StyleProp.PADDING, pR, EdgeMask.RIGHT), 0);
    setIfChanged(st, 'pB', pB, () => producer.setStyleEdgesF32(id, StyleProp.PADDING, pB, EdgeMask.BOTTOM), 0);
    setIfChanged(st, 'pL', pL, () => producer.setStyleEdgesF32(id, StyleProp.PADDING, pL, EdgeMask.LEFT), 0);

    // 3. Alignment & container-specific layout props
    const hA = mapHAlign(view.horizontalAlignment);
    const vA = mapVAlign(view.verticalAlignment);
    setIfChanged(st, 'hA', hA, () => producer.setStyleI32(id, DesktopStyleProp.HORIZONTAL_ALIGNMENT, hA), 0);
    setIfChanged(st, 'vA', vA, () => producer.setStyleI32(id, DesktopStyleProp.VERTICAL_ALIGNMENT, vA), 0);

    const gap = Number(view.gap) || 0;
    const rGap = Number(view.rowGap) || 0;
    const cGap = Number(view.columnGap) || 0;
    setIfChanged(st, 'gap', gap, () => producer.setStyleF32(id, StyleProp.GAP, gap), 0);
    setIfChanged(st, 'rGap', rGap, () => producer.setStyleF32(id, StyleProp.ROW_GAP, rGap), 0);
    setIfChanged(st, 'cGap', cGap, () => producer.setStyleF32(id, StyleProp.COLUMN_GAP, cGap), 0);

    if (op === DesktopWidgetOpcode.STACK_LAYOUT || op === DesktopWidgetOpcode.WRAP_LAYOUT) {
      const defHoriz = op === DesktopWidgetOpcode.WRAP_LAYOUT;
      const orient = view.orientation ? (view.orientation === 'horizontal' ? 1 : 0) : defHoriz ? 1 : 0;
      setIfChanged(
        st,
        'orient',
        orient,
        () => producer.setStyleI32(id, DesktopStyleProp.ORIENTATION, orient),
        defHoriz ? 1 : 0,
      );
    }
    if (op === DesktopWidgetOpcode.WRAP_LAYOUT) {
      const iw = view.itemWidth !== undefined && view.itemWidth !== 'auto' ? parseDesktopEdgePx(view.itemWidth) : -1;
      const ih = view.itemHeight !== undefined && view.itemHeight !== 'auto' ? parseDesktopEdgePx(view.itemHeight) : -1;
      setIfChanged(st, 'wiW', iw, () => producer.setStyleF32(id, DesktopStyleProp.WRAP_ITEM_WIDTH, iw), -1);
      setIfChanged(st, 'wiH', ih, () => producer.setStyleF32(id, DesktopStyleProp.WRAP_ITEM_HEIGHT, ih), -1);
    }
    if (op === DesktopWidgetOpcode.GRID_LAYOUT) {
      const rowsStr = view.rows || view.getRows?.().map((s) => s.toSpecString()).join(',') || '';
      const colsStr = view.columns || view.getColumns?.().map((s) => s.toSpecString()).join(',') || '';
      setIfChanged(
        st,
        'gRows',
        rowsStr,
        () => producer.setWidgetStringProp(id, DesktopWidgetOpcode.VIEW, DesktopViewProp.GRID_ROWS_SPEC, rowsStr),
        '',
      );
      setIfChanged(
        st,
        'gCols',
        colsStr,
        () => producer.setWidgetStringProp(id, DesktopWidgetOpcode.VIEW, DesktopViewProp.GRID_COLS_SPEC, colsStr),
        '',
      );
    }
    if (op === DesktopWidgetOpcode.FLEXBOX_LAYOUT || op === DesktopWidgetOpcode.VIEW) {
      const fd = mapFlexDirection(view.flexDirection);
      const fw = mapFlexWrap(view.flexWrap);
      const jc = mapJustify(view.justifyContent);
      const ai = mapAlignItems(view.alignItems);
      setIfChanged(st, 'fd', fd, () => producer.setStyleI32(id, StyleProp.FLEX_DIRECTION, fd), 0);
      setIfChanged(st, 'fw', fw, () => producer.setStyleI32(id, StyleProp.FLEX_WRAP, fw), 0);
      setIfChanged(st, 'jc', jc, () => producer.setStyleI32(id, StyleProp.JUSTIFY_CONTENT, jc), 0);
      setIfChanged(st, 'ai', ai, () => producer.setStyleI32(id, StyleProp.ALIGN_ITEMS, ai), 0);
    }
    if (op === DesktopWidgetOpcode.DOCK_LAYOUT) {
      const slc = view.stretchLastChild !== false ? 1 : 0;
      setIfChanged(st, 'slc', slc, () => producer.setStyleI32(id, DesktopStyleProp.STRETCH_LAST_CHILD, slc), 1);
    }

    // Child attached layout props (Grid/Flex/Dock/Absolute)
    const gRow = Number(view.row) || 0;
    const gCol = Number(view.col) || 0;
    const gRS = Math.max(1, Number(view.rowSpan) || 1);
    const gCS = Math.max(1, Number(view.colSpan) || 1);
    setIfChanged(st, 'gR', gRow, () => producer.setStyleI32(id, DesktopStyleProp.GRID_ROW, gRow), 0);
    setIfChanged(st, 'gC', gCol, () => producer.setStyleI32(id, DesktopStyleProp.GRID_COL, gCol), 0);
    setIfChanged(st, 'gRS', gRS, () => producer.setStyleI32(id, DesktopStyleProp.GRID_ROW_SPAN, gRS), 1);
    setIfChanged(st, 'gCS', gCS, () => producer.setStyleI32(id, DesktopStyleProp.GRID_COL_SPAN, gCS), 1);

    const fg = Number(view.flexGrow) || 0;
    const fs = view.flexShrink !== undefined ? Number(view.flexShrink) : 1;
    const aSelf = mapAlignSelf(view.alignSelf);
    const fOrd = Number(view.order) || 0;
    setIfChanged(st, 'fg', fg, () => producer.setStyleF32(id, StyleProp.FLEX_GROW, fg), 0);
    setIfChanged(st, 'fs', fs, () => producer.setStyleF32(id, StyleProp.FLEX_SHRINK, fs), 1);
    emitDim('fb', StyleProp.FLEX_BASIS, view.flexBasis);
    setIfChanged(st, 'aSelf', aSelf, () => producer.setStyleI32(id, StyleProp.ALIGN_SELF, aSelf), 0);
    setIfChanged(st, 'fOrd', fOrd, () => producer.setStyleI32(id, DesktopStyleProp.FLEX_ORDER, fOrd), 0);

    const dk = mapDock(view.dock);
    setIfChanged(st, 'dk', dk, () => producer.setStyleI32(id, DesktopStyleProp.DOCK, dk), 0);
    const aL = parseDesktopEdgePx(view.left);
    const aT = parseDesktopEdgePx(view.top);
    setIfChanged(st, 'aL', aL, () => producer.setStyleF32(id, DesktopStyleProp.ABS_LEFT, aL), 0);
    setIfChanged(st, 'aT', aT, () => producer.setStyleF32(id, DesktopStyleProp.ABS_TOP, aT), 0);

    // 3b. Web / CSS Grid & Mason v2 layout props
    const symProps = readCompatSymbolProps(view);
    const rawDisplay = readWebProp<string>(view, 'display');
    const dispVal = mapDisplay(rawDisplay);
    if (dispVal !== null) {
      setIfChanged(st, 'disp', dispVal, () => producer.setStyleI32(id, StyleProp.DISPLAY, dispVal), -1);
    }

    const rawPos = readWebProp<string>(view, 'position');
    const posVal = mapPosition(rawPos);
    setIfChanged(st, 'pos', posVal, () => producer.setStyleI32(id, StyleProp.POSITION_TYPE, posVal), 0);

    const hasExplicitProp = (key: string, val: unknown): boolean => {
      if (val === undefined || val === null || val === 'auto') return false;
      if (val !== 0 && val !== '') return true;
      return (
        Object.prototype.hasOwnProperty.call(view, key) ||
        Boolean(symProps?.has(key)) ||
        (view.style !== undefined && Object.prototype.hasOwnProperty.call(view.style, key))
      );
    };
    const rawTop = readWebProp(view, 'top');
    const rawRight = readWebProp(view, 'right');
    const rawBottom = readWebProp(view, 'bottom');
    const rawLeft = readWebProp(view, 'left');
    if (posVal === PositionType.ABSOLUTE || rawRight !== undefined || rawBottom !== undefined) {
      if (hasExplicitProp('top', rawTop)) {
        const v = parseDesktopEdgePx(rawTop);
        setIfChanged(st, 'inT', v, () => producer.setStyleEdgesF32(id, StyleProp.INSET, v, EdgeMask.TOP), NaN);
      }
      if (hasExplicitProp('right', rawRight)) {
        const v = parseDesktopEdgePx(rawRight);
        setIfChanged(st, 'inR', v, () => producer.setStyleEdgesF32(id, StyleProp.INSET, v, EdgeMask.RIGHT), NaN);
      }
      if (hasExplicitProp('bottom', rawBottom)) {
        const v = parseDesktopEdgePx(rawBottom);
        setIfChanged(st, 'inB', v, () => producer.setStyleEdgesF32(id, StyleProp.INSET, v, EdgeMask.BOTTOM), NaN);
      }
      if (hasExplicitProp('left', rawLeft)) {
        const v = parseDesktopEdgePx(rawLeft);
        setIfChanged(st, 'inL', v, () => producer.setStyleEdgesF32(id, StyleProp.INSET, v, EdgeMask.LEFT), NaN);
      }
    }

    const rawAspect = readWebProp<number>(view, 'aspectRatio');
    const aspect = typeof rawAspect === 'number' && Number.isFinite(rawAspect) && rawAspect > 0 ? rawAspect : 0;
    setIfChanged(
      st,
      'ar',
      aspect,
      () => producer.setStyleF32(id, StyleProp.ASPECT_RATIO, aspect, StyleUnit.POINTS),
      0,
    );

    const emitLayoutStr = (key: string, propId: number, raw: unknown): void => {
      if (raw === undefined || raw === null) return;
      const str = String(raw).trim();
      setIfChanged(
        st!,
        key,
        str,
        () => producer.setWidgetStringProp(id, DesktopLayoutOpcode.LAYOUT_SET_STR, propId, str),
        '',
      );
    };

    emitLayoutStr('gtc', DesktopStyleProp.GRID_TEMPLATE_COLS, readWebProp(view, 'gridTemplateColumns'));
    emitLayoutStr('gtr', DesktopStyleProp.GRID_TEMPLATE_ROWS, readWebProp(view, 'gridTemplateRows'));
    emitLayoutStr('gac', DesktopStyleProp.GRID_AUTO_COLS, readWebProp(view, 'gridAutoColumns'));
    emitLayoutStr('gar', DesktopStyleProp.GRID_AUTO_ROWS, readWebProp(view, 'gridAutoRows'));
    emitLayoutStr('gaf', DesktopStyleProp.GRID_AUTO_FLOW, readWebProp(view, 'gridAutoFlow'));
    emitLayoutStr('gcol', DesktopStyleProp.GRID_COLUMN, readWebProp(view, 'gridColumn'));
    emitLayoutStr('grow', DesktopStyleProp.GRID_ROW_SHORTHAND, readWebProp(view, 'gridRow'));
    emitLayoutStr('gcs', DesktopStyleProp.GRID_COL_START, readWebProp(view, 'gridColumnStart'));
    emitLayoutStr('gce', DesktopStyleProp.GRID_COL_END, readWebProp(view, 'gridColumnEnd'));
    emitLayoutStr('grs', DesktopStyleProp.GRID_ROW_START, readWebProp(view, 'gridRowStart'));
    emitLayoutStr('gre', DesktopStyleProp.GRID_ROW_END, readWebProp(view, 'gridRowEnd'));
    emitLayoutStr('gta', DesktopStyleProp.GRID_TEMPLATE_AREAS, readWebProp(view, 'gridTemplateAreas'));
    emitLayoutStr('ga', DesktopStyleProp.GRID_AREA, readWebProp(view, 'gridArea'));

    const dirVal = mapDirection(readWebProp<string>(view, 'direction'));
    if (dirVal !== null) {
      setIfChanged(st, 'dir', dirVal, () => producer.setStyleI32(id, DesktopStyleProp.DIRECTION, dirVal), 0);
    }
    const wmVal = mapWritingMode(readWebProp<string>(view, 'writingMode'));
    if (wmVal !== null) {
      setIfChanged(st, 'wm', wmVal, () => producer.setStyleI32(id, DesktopStyleProp.WRITING_MODE, wmVal), 0);
    }
    const rawZ = readWebProp<number | string>(view, 'zIndex');
    if (rawZ !== undefined && rawZ !== null && rawZ !== '' && rawZ !== 'auto') {
      const zNum = typeof rawZ === 'number' ? rawZ : Number.parseInt(String(rawZ), 10);
      if (Number.isFinite(zNum)) {
        setIfChanged(st, 'zi', Math.round(zNum), () => producer.setStyleI32(id, DesktopStyleProp.Z_INDEX, Math.round(zNum)), 0);
      }
    }

    const ac = mapAlignContent(readWebProp<string>(view, 'alignContent'));
    if (ac !== null) {
      setIfChanged(st, 'ac', ac, () => producer.setStyleI32(id, DesktopStyleProp.ALIGN_CONTENT, ac), -1);
    }
    const ji = mapJustifyItems(readWebProp<string>(view, 'justifyItems'));
    if (ji !== null) {
      setIfChanged(st, 'ji', ji, () => producer.setStyleI32(id, DesktopStyleProp.JUSTIFY_ITEMS, ji), -1);
    }
    const js = mapJustifySelf(readWebProp<string>(view, 'justifySelf'));
    if (js !== null) {
      setIfChanged(st, 'js', js, () => producer.setStyleI32(id, DesktopStyleProp.JUSTIFY_SELF, js), -1);
    }

    // 3c. Mason v2.1 full Web CSS declaration block (`NS_MASON_RING_OP_APPLY_CSS_BLOCK = 0x25`)
    const cssBlock = collectWebCssBlock(view, st.props.has('cssBlk'), symProps);
    if (cssBlock.length > 0 || st.props.has('cssBlk')) {
      setIfChanged(
        st,
        'cssBlk',
        cssBlock,
        () => producer.setWidgetStringProp(id, DesktopLayoutOpcode.APPLY_CSS_BLOCK, 0, cssBlock),
        '',
      );
    }

    // 4. Host visuals & transforms
    const isSwitch = op === DesktopWidgetOpcode.STD_SWITCH || op === DesktopWidgetOpcode.SWITCH;
    const isProgress = op === DesktopWidgetOpcode.STD_PROGRESS || op === DesktopWidgetOpcode.PROGRESS;
    const rawBg = parseDesktopColorRgba(view.backgroundColor, 0);
    const hostBg = isSwitch || isProgress ? 0 : rawBg;
    setIfChanged(st, 'bg', hostBg, () => producer.setHostBgColor(id, hostBg), 0);

    const opacity = typeof view.opacity === 'number' && Number.isFinite(view.opacity) ? view.opacity : 1;
    setIfChanged(st, 'op', opacity, () => producer.setHostOpacity(id, opacity), 1);

    const vis = mapVisibility(view.visibility);
    setIfChanged(st, 'vis', vis, () => producer.setHostVisibility(id, vis), HostVisibility.VISIBLE);

    const radius = Number(view.borderTopLeftRadius) || 0;
    const bWidth = Number(view.borderTopWidth) || 0;
    const bColor = parseDesktopColorRgba(view.borderTopColor, 0);

    const hasSurfacePaint = hostBg !== 0 || radius > 0 || (bWidth > 0 && bColor !== 0);
    const clip = Boolean(view.clipToOutline || (view.clipToBounds && hasSurfacePaint));
    setIfChanged(st, 'clip', clip, () => producer.setHostClip(id, clip), false);
    setIfChanged(
      st,
      'rad',
      radius,
      () => producer.setWidgetProp(id, DesktopWidgetOpcode.VIEW, DesktopViewProp.CORNER_RADIUS, f32ToU32(radius)),
      0,
    );
    setIfChanged(
      st,
      'bw',
      bWidth,
      () => producer.setWidgetProp(id, DesktopWidgetOpcode.VIEW, DesktopViewProp.BORDER_WIDTH, f32ToU32(bWidth)),
      0,
    );
    setIfChanged(
      st,
      'bc',
      bColor,
      () => producer.setWidgetProp(id, DesktopWidgetOpcode.VIEW, DesktopViewProp.BORDER_COLOR, bColor),
      0,
    );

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

    const isBtnOp = op === DesktopWidgetOpcode.STD_BUTTON || op === DesktopWidgetOpcode.BUTTON;
    const tapEnabled = viewHasTap(view) || isBtnOp;
    setIfChanged(
      st,
      'tap',
      tapEnabled,
      () => producer.setWidgetProp(id, DesktopWidgetOpcode.VIEW, DesktopViewProp.TAP_ENABLED, tapEnabled ? 1 : 0),
      isBtnOp,
    );

    // 5. Widget-specific props
    const defaultTextCol = darkMode ? darkTextFallback : lightTextFallback;
    const defaultAccent = darkMode ? darkAccentFallback : lightAccentFallback;
    const defaultActivityAccent = parseDesktopColorRgba(
      descriptor.defaultActivityAccentColor,
      isLinux ? defaultAccent : 0x60cdffff,
    );

    if (
      op === DesktopWidgetOpcode.LABEL ||
      op === DesktopWidgetOpcode.TEXT ||
      op === DesktopWidgetOpcode.STD_BUTTON ||
      op === DesktopWidgetOpcode.BUTTON ||
      op === DesktopWidgetOpcode.TEXT_FIELD ||
      op === DesktopWidgetOpcode.TEXT_VIEW ||
      op === DesktopWidgetOpcode.SEARCH_BAR ||
      op === DesktopWidgetOpcode.INPUT
    ) {
      const isBtn = op === DesktopWidgetOpcode.STD_BUTTON || op === DesktopWidgetOpcode.BUTTON;
      const isInp =
        op === DesktopWidgetOpcode.TEXT_FIELD ||
        op === DesktopWidgetOpcode.TEXT_VIEW ||
        op === DesktopWidgetOpcode.SEARCH_BAR ||
        op === DesktopWidgetOpcode.INPUT;
      const wop = isInp
        ? DesktopWidgetOpcode.INPUT
        : isBtn
          ? DesktopWidgetOpcode.BUTTON
          : DesktopWidgetOpcode.TEXT;
      const textVal = view.formattedText ? view.formattedText.toString() : String(view.text ?? '');
      const fontSize = Number.isFinite(view.fontSize) && (view.fontSize ?? 0) > 0 ? view.fontSize! : 14;
      const textCol = parseDesktopColorRgba(view.color, defaultTextCol);
      const tAlign = mapTextAlign(view.textAlignment, isBtn);
      const weight = mapFontWeight(view.fontWeight);
      const italic = view.fontStyle === 'italic';
      const wrap = Boolean(view.textWrap);
      const maxLines = Number(view.maxLines) || 0;
      const family = view.fontFamily ? String(view.fontFamily) : '';

      setIfChanged(st, 'txt', textVal, () => producer.setWidgetStringProp(id, wop, DesktopTextProp.TEXT, textVal));
      setIfChanged(st, 'fsz', fontSize, () => producer.setWidgetPropF32(id, wop, DesktopTextProp.FONT_SIZE, fontSize));
      setIfChanged(st, 'tcol', textCol, () => producer.setWidgetProp(id, wop, DesktopTextProp.COLOR, textCol));
      setIfChanged(st, 'ta', tAlign, () => producer.setWidgetProp(id, wop, DesktopTextProp.TEXT_ALIGN, tAlign));
      setIfChanged(st, 'fwg', weight, () => producer.setWidgetProp(id, wop, DesktopTextProp.FONT_WEIGHT, weight));
      setIfChanged(st, 'fit', italic, () => producer.setWidgetProp(id, wop, DesktopTextProp.FONT_ITALIC, italic ? 1 : 0));
      setIfChanged(st, 'twr', wrap, () => producer.setWidgetProp(id, wop, DesktopTextProp.TEXT_WRAP, wrap ? 1 : 0));
      setIfChanged(st, 'mln', maxLines, () => producer.setWidgetProp(id, wop, DesktopTextProp.MAX_LINES, maxLines));
      if (family) {
        setIfChanged(st, 'ffam', family, () =>
          producer.setWidgetStringProp(id, wop, DesktopTextProp.FONT_FAMILY, family),
        );
      }

      if (isInp) {
        const hint = String(view.hint ?? '');
        const pCol = parseDesktopColorRgba(view.placeholderColor, darkMode ? 0x9ca3afcc : 0x6b7280cc);
        const editable = view.editable !== false;
        const secure = Boolean(view.secure);
        const maxLen = Number.isFinite(view.maxLength) ? Math.max(0, view.maxLength!) : 0;
        setIfChanged(st, 'hint', hint, () => producer.setWidgetStringProp(id, wop, DesktopInputProp.HINT, hint));
        setIfChanged(st, 'pcol', pCol, () => producer.setWidgetProp(id, wop, DesktopInputProp.PLACEHOLDER_COLOR, pCol));
        setIfChanged(st, 'ed', editable, () => producer.setWidgetProp(id, wop, DesktopInputProp.EDITABLE, editable ? 1 : 0));
        setIfChanged(st, 'sec', secure, () => producer.setWidgetProp(id, wop, DesktopInputProp.SECURE, secure ? 1 : 0));
        setIfChanged(st, 'ml', maxLen, () => producer.setWidgetProp(id, wop, DesktopInputProp.MAX_LENGTH, maxLen));
      }
    } else if (isSwitch) {
      const checked = Boolean(view.checked);
      const accent = parseDesktopColorRgba(view.color ?? view.backgroundColor, defaultAccent);
      const offBg = parseDesktopColorRgba(view.offBackgroundColor, 0);
      setIfChanged(st, 'chk', checked, () =>
        producer.setWidgetProp(id, DesktopWidgetOpcode.SWITCH, DesktopSwitchProp.CHECKED, checked ? 1 : 0),
      );
      setIfChanged(st, 'acc', accent, () =>
        producer.setWidgetProp(id, DesktopWidgetOpcode.SWITCH, DesktopSwitchProp.ACCENT_COLOR, accent),
      );
      setIfChanged(st, 'offBg', offBg, () =>
        producer.setWidgetProp(id, DesktopWidgetOpcode.SWITCH, DesktopSwitchProp.OFF_BG_COLOR, offBg),
      );
    } else if (op === DesktopWidgetOpcode.STD_SLIDER || op === DesktopWidgetOpcode.SLIDER) {
      const val = Number(view.value) || 0;
      const minV = Number(view.minValue) || 0;
      const maxV = view.maxValue !== undefined ? Number(view.maxValue) : 100;
      const accent = parseDesktopColorRgba(view.color ?? view.backgroundColor, defaultAccent);
      setIfChanged(st, 'sMin', minV, () =>
        producer.setWidgetPropF32(id, DesktopWidgetOpcode.SLIDER, DesktopSliderProp.MIN_VALUE, minV),
      );
      setIfChanged(st, 'sMax', maxV, () =>
        producer.setWidgetPropF32(id, DesktopWidgetOpcode.SLIDER, DesktopSliderProp.MAX_VALUE, maxV),
      );
      setIfChanged(st, 'sVal', val, () =>
        producer.setWidgetPropF32(id, DesktopWidgetOpcode.SLIDER, DesktopSliderProp.VALUE, val),
      );
      setIfChanged(st, 'acc', accent, () =>
        producer.setWidgetProp(id, DesktopWidgetOpcode.SLIDER, DesktopSliderProp.ACCENT_COLOR, accent),
      );
    } else if (isProgress) {
      const val = Number(view.value) || 0;
      const maxV = view.maxValue !== undefined ? Number(view.maxValue) : 100;
      const accent = parseDesktopColorRgba(view.color, defaultAccent);
      const track = rawBg;
      setIfChanged(st, 'pMax', maxV, () =>
        producer.setWidgetPropF32(id, DesktopWidgetOpcode.PROGRESS, DesktopProgressProp.MAX_VALUE, maxV),
      );
      setIfChanged(st, 'pVal', val, () =>
        producer.setWidgetPropF32(id, DesktopWidgetOpcode.PROGRESS, DesktopProgressProp.VALUE, val),
      );
      setIfChanged(st, 'acc', accent, () =>
        producer.setWidgetProp(id, DesktopWidgetOpcode.PROGRESS, DesktopProgressProp.ACCENT_COLOR, accent),
      );
      setIfChanged(st, 'trk', track, () =>
        producer.setWidgetProp(id, DesktopWidgetOpcode.PROGRESS, DesktopProgressProp.TRACK_COLOR, track),
      );
    } else if (
      op === DesktopWidgetOpcode.STD_ACTIVITY_INDICATOR ||
      op === DesktopWidgetOpcode.ACTIVITY_INDICATOR
    ) {
      const busy = Boolean(view.busy);
      const accent = parseDesktopColorRgba(view.color, defaultActivityAccent);
      setIfChanged(st, 'busy', busy, () =>
        producer.setWidgetProp(id, DesktopWidgetOpcode.ACTIVITY_INDICATOR, DesktopActivityProp.BUSY, busy ? 1 : 0),
      );
      setIfChanged(st, 'acc', accent, () =>
        producer.setWidgetProp(id, DesktopWidgetOpcode.ACTIVITY_INDICATOR, DesktopActivityProp.ACCENT_COLOR, accent),
      );
    } else if (op === DesktopWidgetOpcode.SCROLL_VIEW || op === DesktopWidgetOpcode.SCROLL) {
      const orient = view.orientation === 'horizontal' ? 1 : 0;
      const showBar = view.scrollBarIndicatorVisible !== false ? 1 : 0;
      setIfChanged(st, 'sOri', orient, () =>
        producer.setWidgetProp(id, DesktopWidgetOpcode.SCROLL, DesktopScrollProp.ORIENTATION, orient),
      );
      setIfChanged(st, 'sBar', showBar, () =>
        producer.setWidgetProp(id, DesktopWidgetOpcode.SCROLL, DesktopScrollProp.SHOW_INDICATOR, showBar),
      );
    } else if (op === DesktopWidgetOpcode.STD_IMAGE || op === DesktopWidgetOpcode.IMAGE) {
      const src = typeof view.src === 'string' ? view.src : '';
      const stretch = mapImageStretch(view.stretch);
      setIfChanged(st, 'src', src, () =>
        producer.setWidgetStringProp(id, DesktopWidgetOpcode.IMAGE, DesktopImageProp.SRC, src),
      );
      setIfChanged(st, 'str', stretch, () =>
        producer.setWidgetProp(id, DesktopWidgetOpcode.IMAGE, DesktopImageProp.STRETCH, stretch),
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

  const syncNow = (): DesktopRuntimeStats => {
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
  const unsubEvents = runtime.onEvent((ev: DesktopHostEvent) => {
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
      case 'hover':
        if (view.hasListeners?.('hover')) {
          view.notify?.({ eventName: 'hover', object: view, x: ev.x ?? 0, y: ev.y ?? 0 });
        }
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
      case 'focus':
        if (typeof view._onSabUiEvent === 'function') {
          view._onSabUiEvent('focus');
        } else if (view.hasListeners?.('focus')) {
          view.notify?.({ eventName: 'focus', object: view });
        }
        break;
      case 'blur':
        if (typeof view._onSabUiEvent === 'function') {
          view._onSabUiEvent('blur');
        } else if (view.hasListeners?.('blur')) {
          view.notify?.({ eventName: 'blur', object: view });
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
      // Force re-evaluation of default theme colors on dark/light flip
      for (const st of viewToState.values()) {
        st.props.delete('tcol');
        st.props.delete('pcol');
        st.props.delete('acc');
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
