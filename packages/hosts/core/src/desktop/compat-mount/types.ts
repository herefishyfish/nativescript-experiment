import type { NodeId, Rect } from '@ns-experiment/kernel';
import type {
  DesktopRuntime,
  DesktopRuntimeStats,
  DesktopWindowOptions,
} from '../runtime.js';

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

export interface CompatViewNode {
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
  // Web / CSS Grid & Mason layout props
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
  // Mason.1 full Web CSS props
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

export interface SyncedState {
  nodeId: NodeId;
  opcode: number;
  childrenIds: NodeId[];
  props: Map<string, number | string | boolean>;
}

export interface DesktopThemeFallbacks {
  readonly isLinux: boolean;
  readonly darkTextFallback: number;
  readonly lightTextFallback: number;
  readonly darkAccentFallback: number;
  readonly lightAccentFallback: number;
}
