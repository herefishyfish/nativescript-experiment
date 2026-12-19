import { ensureReactTimers } from './ensure-timers.js';
import { createContext, type Context, type ReactNode } from 'react';
import ReactReconciler from 'react-reconciler';
import {
  ConcurrentRoot,
  DefaultEventPriority,
  LegacyRoot,
  NoEventPriority,
} from 'react-reconciler/constants';
import {
  A11yLiveRegion,
  A11yProp,
  A11yRole,
  A11yState,
  AlignItems,
  AlignSelf,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  HostVisibility,
  JsKernelBackend,
  JustifyContent,
  PositionType,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  appendChild,
  computeLayout,
  createNode,
  destroyNode,
  encodeCreateNodeFlags,
  f32ToU32,
  flush,
  insertBefore,
  removeChild,
  resolveLayoutBackendId,
  setDefaultLayoutBackend,
  setHostA11yI32,
  setHostA11yStr,
  setHostBgColor,
  setHostClip,
  setHostOpacity,
  setHostVisibility,
  setRoot,
  setStyleEdgesF32,
  setStyleF32,
  setStyleI32,
  setWidgetProp,
  setWidgetStringProp,
  type Kernel,
  type LayoutBackendSpec,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_INPUT,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
} from './constants.js';
import {
  LEGACY_TAG_OPCODES,
  LegacyLayoutKind,
  applyLegacyContainerDefaults,
  applyLegacyOrientation,
  convertLegacyGridTracks,
  formatLegacyGridPlacement,
} from './legacy.js';

ensureReactTimers();

export interface NsReactInstance {
  readonly id: NodeId;
  readonly opcode: number;
  readonly type: string;
  readonly isText: boolean;
  readonly backendId?: number;
  parent: NsReactInstance | null;
  children: NsReactInstance[];
  props: Record<string, unknown>;
  text?: string;
}

export interface NsReactContainer {
  readonly root: NsReactInstance;
  viewport?: { width: number; height: number } | undefined;
}

export interface NsReactHostConfigOptions {
  /** Optional default layout backend (`'standard'`, `'mason'`, `'yoga'`, or numeric ID). */
  backend?: LayoutBackendSpec | undefined;
  customTags?: Readonly<Record<string, number>> | undefined;
  /**
   * Optional host hook notified after SAB ring flush whenever a node gains or
   * loses interactive `onTap`/`onClick` handlers (e.g. `NsAndroidRuntime.setNodeClickable`).
   */
  onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined;
  /**
   * Optional hook invoked at the end of every commit flush after MasonKit layout
   * and SAB ring drain complete.
   */
  onAfterFlush?: ((drained: number) => void) | undefined;
}

export interface NsReactRootOptions extends NsReactHostConfigOptions {
  viewport?: { width: number; height: number } | undefined;
  rootStyle?: Record<string, unknown> | undefined;
  rootProps?: Record<string, unknown> | undefined;
  concurrent?: boolean | undefined;
  onUncaughtError?: ((error: unknown) => void) | undefined;
  onCaughtError?: ((error: unknown) => void) | undefined;
  onRecoverableError?: ((error: unknown) => void) | undefined;
}

export interface NsReactRoot {
  readonly container: NsReactContainer;
  readonly hostConfig: NsReactHostConfig;
  render(element: ReactNode): void;
  unmount(): void;
  flush(): number;
  flushSync<R>(fn: () => R): R;
}

export type NsReactUpdatePayload = ReadonlyArray<readonly [key: string, value: unknown]>;
export type NsReactTimeoutHandle = ReturnType<typeof setTimeout> | number;

export const TAG_OPCODES: Readonly<Record<string, number>> = {
  ...LEGACY_TAG_OPCODES,
  view: WidgetOpcode.VIEW,
  View: WidgetOpcode.VIEW,
  'ns-view': WidgetOpcode.VIEW,
  div: WidgetOpcode.VIEW,
  main: WidgetOpcode.VIEW,
  section: WidgetOpcode.VIEW,
  header: WidgetOpcode.VIEW,
  footer: WidgetOpcode.VIEW,
  article: WidgetOpcode.VIEW,
  text: WidgetOpcode.TEXT,
  Text: WidgetOpcode.TEXT,
  'ns-text': WidgetOpcode.TEXT,
  label: WidgetOpcode.TEXT,
  Label: WidgetOpcode.TEXT,
  span: WidgetOpcode.TEXT,
  p: WidgetOpcode.TEXT,
  h1: WidgetOpcode.TEXT,
  h2: WidgetOpcode.TEXT,
  h3: WidgetOpcode.TEXT,
  h4: WidgetOpcode.TEXT,
  h5: WidgetOpcode.TEXT,
  h6: WidgetOpcode.TEXT,
  image: WidgetOpcode.IMAGE,
  Image: WidgetOpcode.IMAGE,
  'ns-image': WidgetOpcode.IMAGE,
  img: WidgetOpcode.IMAGE,
  Img: WidgetOpcode.IMAGE,
  scroll: OP_WIDGET_SCROLL,
  Scroll: OP_WIDGET_SCROLL,
  ScrollView: OP_WIDGET_SCROLL,
  'ns-scroll': OP_WIDGET_SCROLL,
  input: OP_WIDGET_INPUT,
  Input: OP_WIDGET_INPUT,
  TextField: OP_WIDGET_INPUT,
  'text-field': OP_WIDGET_INPUT,
  'ns-input': OP_WIDGET_INPUT,
  list: 0xa5,
  canvas: 0xa6,
  navigation: 0xa7,
  button: OP_WIDGET_BUTTON,
  Button: OP_WIDGET_BUTTON,
  'ns-button': OP_WIDGET_BUTTON,
  switch: OP_WIDGET_SWITCH,
  Switch: OP_WIDGET_SWITCH,
  'ns-switch': OP_WIDGET_SWITCH,
  slider: OP_WIDGET_SLIDER,
  Slider: OP_WIDGET_SLIDER,
  'ns-slider': OP_WIDGET_SLIDER,
};

const NAMED_COLORS: Readonly<Record<string, number>> = {
  transparent: 0x00000000,
  black: 0x000000ff,
  white: 0xffffffff,
  red: 0xff0000ff,
  green: 0x008000ff,
  blue: 0x0000ffff,
  gray: 0x808080ff,
  grey: 0x808080ff,
  lightgray: 0xd3d3d3ff,
  darkgray: 0xa9a9a9ff,
  silver: 0xc0c0c0ff,
  yellow: 0xffff00ff,
  orange: 0xffa500ff,
  purple: 0x800080ff,
  cyan: 0x00ffffff,
  aqua: 0x00ffffff,
  magenta: 0xff00ffff,
  fuchsia: 0xff00ffff,
  pink: 0xffc0cbff,
  navy: 0x000080ff,
  teal: 0x008080ff,
  lime: 0x00ff00ff,
  maroon: 0x800000ff,
  olive: 0x808000ff,
};

const FLEX_DIR: Readonly<Record<string, FlexDirection>> = {
  row: FlexDirection.ROW,
  column: FlexDirection.COLUMN,
  'row-reverse': FlexDirection.ROW_REVERSE,
  'column-reverse': FlexDirection.COLUMN_REVERSE,
};

const FLEX_WRAP: Readonly<Record<string, FlexWrap>> = {
  nowrap: FlexWrap.NO_WRAP,
  'no-wrap': FlexWrap.NO_WRAP,
  wrap: FlexWrap.WRAP,
  'wrap-reverse': FlexWrap.WRAP_REVERSE,
};

const JUSTIFY: Readonly<Record<string, JustifyContent>> = {
  'flex-start': JustifyContent.FLEX_START,
  start: JustifyContent.FLEX_START,
  'flex-end': JustifyContent.FLEX_END,
  end: JustifyContent.FLEX_END,
  center: JustifyContent.CENTER,
  'space-between': JustifyContent.SPACE_BETWEEN,
  'space-around': JustifyContent.SPACE_AROUND,
  'space-evenly': JustifyContent.SPACE_EVENLY,
};

const ALIGN: Readonly<Record<string, AlignItems>> = {
  stretch: AlignItems.STRETCH,
  'flex-start': AlignItems.FLEX_START,
  start: AlignItems.FLEX_START,
  'flex-end': AlignItems.FLEX_END,
  end: AlignItems.FLEX_END,
  center: AlignItems.CENTER,
  baseline: AlignItems.BASELINE,
};

const ALIGN_SELF: Readonly<Record<string, AlignSelf>> = {
  auto: AlignSelf.AUTO,
  stretch: AlignSelf.STRETCH,
  'flex-start': AlignSelf.FLEX_START,
  'flex-end': AlignSelf.FLEX_END,
  center: AlignSelf.CENTER,
  baseline: AlignSelf.BASELINE,
};

const DISPLAY: Readonly<Record<string, number>> = {
  flex: DisplayMode.FLEX,
  block: DisplayMode.BLOCK,
  none: DisplayMode.NONE,
  grid: DisplayMode.GRID,
  inline: 4,
  'inline-block': 5,
  'inline-flex': 6,
  'inline-grid': 7,
};

const VISIBILITY: Readonly<Record<string, HostVisibility>> = {
  visible: HostVisibility.VISIBLE,
  hidden: HostVisibility.HIDDEN,
  collapse: HostVisibility.COLLAPSED,
  collapsed: HostVisibility.COLLAPSED,
};

const TEXT_ALIGN: Readonly<Record<string, number>> = {
  initial: 0,
  left: 0,
  start: 0,
  center: 1,
  right: 2,
  end: 2,
};

const IMAGE_STRETCH: Readonly<Record<string, number>> = {
  none: 0,
  aspectFit: 1,
  'aspect-fit': 1,
  aspectfit: 1,
  contain: 1,
  aspectFill: 2,
  'aspect-fill': 2,
  aspectfill: 2,
  cover: 2,
  fill: 3,
  'scale-down': 4,
  scaleDown: 4,
};

const A11Y_ROLE_MAP: Readonly<Record<string, A11yRole>> = {
  none: A11yRole.NONE,
  button: A11yRole.BUTTON,
  link: A11yRole.LINK,
  header: A11yRole.HEADER,
  heading: A11yRole.HEADER,
  image: A11yRole.IMAGE,
  img: A11yRole.IMAGE,
  imagebutton: A11yRole.IMAGE_BUTTON,
  'image-button': A11yRole.IMAGE_BUTTON,
  search: A11yRole.SEARCH,
  summary: A11yRole.SUMMARY,
  statictext: A11yRole.STATIC_TEXT,
  'static-text': A11yRole.STATIC_TEXT,
  text: A11yRole.STATIC_TEXT,
  adjustable: A11yRole.ADJUSTABLE,
  slider: A11yRole.ADJUSTABLE,
  checkbox: A11yRole.CHECKBOX,
  switch: A11yRole.SWITCH,
  radiobutton: A11yRole.RADIO_BUTTON,
  'radio-button': A11yRole.RADIO_BUTTON,
  radio: A11yRole.RADIO_BUTTON,
  tab: A11yRole.TAB,
  progressbar: A11yRole.PROGRESS_BAR,
  'progress-bar': A11yRole.PROGRESS_BAR,
  spinbutton: A11yRole.SPIN_BUTTON,
  'spin-button': A11yRole.SPIN_BUTTON,
  playssound: A11yRole.PLAYS_SOUND,
  keyboardkey: A11yRole.KEYBOARD_KEY,
};

const A11Y_STATE_MAP: Readonly<Record<string, A11yState>> = {
  normal: A11yState.NORMAL,
  selected: A11yState.SELECTED,
  checked: A11yState.CHECKED,
  unchecked: A11yState.UNCHECKED,
  disabled: A11yState.DISABLED,
};

const A11Y_LIVE_MAP: Readonly<Record<string, A11yLiveRegion>> = {
  none: A11yLiveRegion.NONE,
  off: A11yLiveRegion.NONE,
  polite: A11yLiveRegion.POLITE,
  assertive: A11yLiveRegion.ASSERTIVE,
};

const KEYBOARD_TYPE_MAP: Readonly<Record<string, number>> = {
  default: 0,
  text: 0,
  email: 1,
  number: 2,
  phone: 3,
  url: 4,
  decimal: 5,
};

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function isTextAggregatingOpcode(opcode: number): boolean {
  return opcode === WidgetOpcode.TEXT || opcode === WidgetOpcode.BUTTON;
}

function normalizePropKey(key: string): string {
  return key.includes('-')
    ? key.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())
    : key;
}

function parseBoolAttr(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const s = String(value ?? '').trim().toLowerCase();
  return s === '' || s === 'true' || s === '1' || s === 'yes';
}

function parseRgba(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value >>> 0;
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!s) return null;
  const lower = s.toLowerCase();
  const named = NAMED_COLORS[lower];
  if (named !== undefined) return named;
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      const r = Number.parseInt(hex[0]! + hex[0]!, 16);
      const g = Number.parseInt(hex[1]! + hex[1]!, 16);
      const b = Number.parseInt(hex[2]! + hex[2]!, 16);
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
      return (((r << 24) | (g << 16) | (b << 8) | 0xff) >>> 0);
    }
    if (hex.length === 6) {
      const n = Number.parseInt(hex, 16);
      return Number.isNaN(n) ? null : (((n << 8) | 0xff) >>> 0);
    }
    if (hex.length === 8) {
      const n = Number.parseInt(hex, 16);
      return Number.isNaN(n) ? null : n >>> 0;
    }
    return null;
  }
  const rgbaMatch =
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(s);
  if (rgbaMatch) {
    const r = Math.min(255, Math.max(0, Number.parseInt(rgbaMatch[1]!, 10)));
    const g = Math.min(255, Math.max(0, Number.parseInt(rgbaMatch[2]!, 10)));
    const b = Math.min(255, Math.max(0, Number.parseInt(rgbaMatch[3]!, 10)));
    const aRaw = rgbaMatch[4] !== undefined ? Number.parseFloat(rgbaMatch[4]) : 1;
    const a = Math.min(255, Math.max(0, Math.round((Number.isFinite(aRaw) ? aRaw : 1) * 255)));
    return (((r << 24) | (g << 16) | (b << 8) | a) >>> 0);
  }
  return null;
}

function parseDim(value: unknown): { value: number; unit: StyleUnit } | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { value, unit: StyleUnit.POINTS };
  }
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return null;
    if (s === 'auto') return { value: 0, unit: StyleUnit.AUTO };
    if (s.endsWith('%')) {
      const n = Number.parseFloat(s.slice(0, -1));
      if (Number.isFinite(n)) return { value: n, unit: StyleUnit.PERCENT };
    }
    const n = Number.parseFloat(s);
    if (Number.isFinite(n)) return { value: n, unit: StyleUnit.POINTS };
  }
  return null;
}

function parseEdgeShorthand(
  value: unknown,
): Array<{ edge: EdgeMask; amount: number }> | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return [{ edge: EdgeMask.ALL, amount: value }];
  }
  if (typeof value !== 'string') return null;
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map((p) => Number.parseFloat(p))
    .filter((n) => Number.isFinite(n));
  if (parts.length === 1) {
    return [{ edge: EdgeMask.ALL, amount: parts[0]! }];
  }
  if (parts.length === 2) {
    return [
      { edge: EdgeMask.VERTICAL, amount: parts[0]! },
      { edge: EdgeMask.HORIZONTAL, amount: parts[1]! },
    ];
  }
  if (parts.length === 3) {
    return [
      { edge: EdgeMask.TOP, amount: parts[0]! },
      { edge: EdgeMask.HORIZONTAL, amount: parts[1]! },
      { edge: EdgeMask.BOTTOM, amount: parts[2]! },
    ];
  }
  if (parts.length >= 4) {
    return [
      { edge: EdgeMask.TOP, amount: parts[0]! },
      { edge: EdgeMask.RIGHT, amount: parts[1]! },
      { edge: EdgeMask.BOTTOM, amount: parts[2]! },
      { edge: EdgeMask.LEFT, amount: parts[3]! },
    ];
  }
  return null;
}

function isDirectTextChildren(children: unknown): boolean {
  if (typeof children === 'string' || typeof children === 'number') return true;
  if (Array.isArray(children) && children.length > 0) {
    let hasText = false;
    for (const item of children) {
      if (typeof item === 'string' || typeof item === 'number') {
        hasText = true;
      } else if (item === null || item === undefined || typeof item === 'boolean') {
        continue;
      } else {
        return false;
      }
    }
    return hasText;
  }
  return false;
}

function extractDirectTextChildren(children: unknown): string {
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }
  if (Array.isArray(children)) {
    let out = '';
    for (const item of children) {
      if (typeof item === 'string' || typeof item === 'number') {
        out += String(item);
      }
    }
    return out;
  }
  return '';
}

function forwardHeadlessGridTemplate(kernel: Kernel, nodeId: NodeId, template: string): void {
  if (kernel.backend instanceof JsKernelBackend) {
    const layout = kernel.backend.getLayoutEngine() as
      | { setGridTemplateColumns?: (id: NodeId, tpl: string) => void }
      | null;
    layout?.setGridTemplateColumns?.(nodeId, template);
  }
}

function resetSingleStyleProp(kernel: Kernel, nodeId: NodeId, key: string): void {
  switch (key) {
    case 'width':
      setStyleF32(kernel, nodeId, StyleProp.WIDTH, 0, StyleUnit.AUTO);
      break;
    case 'height':
      setStyleF32(kernel, nodeId, StyleProp.HEIGHT, 0, StyleUnit.AUTO);
      break;
    case 'minWidth':
      setStyleF32(kernel, nodeId, StyleProp.MIN_WIDTH, 0, StyleUnit.AUTO);
      break;
    case 'minHeight':
      setStyleF32(kernel, nodeId, StyleProp.MIN_HEIGHT, 0, StyleUnit.AUTO);
      break;
    case 'maxWidth':
      setStyleF32(kernel, nodeId, StyleProp.MAX_WIDTH, 0, StyleUnit.AUTO);
      break;
    case 'maxHeight':
      setStyleF32(kernel, nodeId, StyleProp.MAX_HEIGHT, 0, StyleUnit.AUTO);
      break;
    case 'flexGrow':
      setStyleF32(kernel, nodeId, StyleProp.FLEX_GROW, 0);
      break;
    case 'flexShrink':
      setStyleF32(kernel, nodeId, StyleProp.FLEX_SHRINK, 1);
      break;
    case 'flexBasis':
      setStyleF32(kernel, nodeId, StyleProp.FLEX_BASIS, 0, StyleUnit.AUTO);
      break;
    case 'opacity':
      setHostOpacity(kernel, nodeId, 1);
      break;
    case 'backgroundColor':
    case 'background':
      setHostBgColor(kernel, nodeId, 0);
      break;
    case 'visibility':
      setHostVisibility(kernel, nodeId, HostVisibility.VISIBLE);
      break;
    case 'display':
      setStyleI32(kernel, nodeId, StyleProp.DISPLAY, DisplayMode.FLEX);
      break;
    case 'borderWidth':
      setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_WIDTH, f32ToU32(0));
      break;
    case 'borderRadius':
    case 'cornerRadius':
      setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_RADIUS, f32ToU32(0));
      break;
  }
}

function hasExplicitPosition(props: Record<string, unknown>): boolean {
  if (props['position'] !== undefined) return true;
  const style = props['style'];
  if (style && typeof style === 'object') {
    return (style as Record<string, unknown>)['position'] !== undefined;
  }
  return false;
}

function applyReactProp(
  kernel: Kernel,
  nodeId: NodeId,
  opcode: number,
  key: string,
  value: unknown,
  allProps?: Record<string, unknown>,
): void {
  if (key === 'children' || key === 'key' || key === 'ref') return;
  if (key === 'style') {
    if (typeof value === 'object' && value !== null) {
      for (const [sk, sv] of Object.entries(value as Record<string, unknown>)) {
        if (sv !== undefined) {
          applyReactProp(kernel, nodeId, opcode, sk, sv, allProps);
        }
      }
    }
    return;
  }
  if (value === undefined || value === null) return;

  const norm = normalizePropKey(key);

  switch (norm) {
    case 'width':
    case 'height':
    case 'minWidth':
    case 'minHeight':
    case 'maxWidth':
    case 'maxHeight':
    case 'flexBasis': {
      const d = parseDim(value);
      if (d) {
        const prop =
          norm === 'width'
            ? StyleProp.WIDTH
            : norm === 'height'
              ? StyleProp.HEIGHT
              : norm === 'minWidth'
                ? StyleProp.MIN_WIDTH
                : norm === 'minHeight'
                  ? StyleProp.MIN_HEIGHT
                  : norm === 'maxWidth'
                    ? StyleProp.MAX_WIDTH
                    : norm === 'maxHeight'
                      ? StyleProp.MAX_HEIGHT
                      : StyleProp.FLEX_BASIS;
        setStyleF32(kernel, nodeId, prop, d.value, d.unit);
      }
      return;
    }
    case 'flex':
    case 'flexGrow': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleF32(kernel, nodeId, StyleProp.FLEX_GROW, n);
      return;
    }
    case 'flexShrink': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleF32(kernel, nodeId, StyleProp.FLEX_SHRINK, n);
      return;
    }
    case 'gap': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleF32(kernel, nodeId, StyleProp.GAP, n);
      return;
    }
    case 'rowGap': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleF32(kernel, nodeId, StyleProp.ROW_GAP, n);
      return;
    }
    case 'columnGap': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleF32(kernel, nodeId, StyleProp.COLUMN_GAP, n);
      return;
    }
    case 'display': {
      const m = typeof value === 'number' ? value : DISPLAY[String(value).trim().toLowerCase()];
      if (m !== undefined) setStyleI32(kernel, nodeId, StyleProp.DISPLAY, m);
      return;
    }
    case 'flexDirection': {
      const m = typeof value === 'number' ? value : FLEX_DIR[String(value).trim().toLowerCase()];
      if (m !== undefined) setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, m);
      return;
    }
    case 'orientation': {
      applyLegacyOrientation(kernel, nodeId, opcode, value);
      return;
    }
    case 'left':
    case 'top':
    case 'right':
    case 'bottom': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        const edge =
          norm === 'left'
            ? EdgeMask.LEFT
            : norm === 'top'
              ? EdgeMask.TOP
              : norm === 'right'
                ? EdgeMask.RIGHT
                : EdgeMask.BOTTOM;
        setStyleEdgesF32(kernel, nodeId, StyleProp.INSET, n, edge);
      }
      return;
    }
    case 'dock': {
      const d = String(value).trim().toLowerCase();
      if (d === 'left') setStyleI32(kernel, nodeId, StyleProp.ALIGN_SELF, AlignSelf.FLEX_START);
      else if (d === 'right') setStyleI32(kernel, nodeId, StyleProp.ALIGN_SELF, AlignSelf.FLEX_END);
      return;
    }
    case 'horizontalAlignment': {
      const a = String(value).trim().toLowerCase();
      const self =
        a === 'left' || a === 'start'
          ? AlignSelf.FLEX_START
          : a === 'center'
            ? AlignSelf.CENTER
            : a === 'right' || a === 'end'
              ? AlignSelf.FLEX_END
              : a === 'stretch'
                ? AlignSelf.STRETCH
                : undefined;
      if (self !== undefined) setStyleI32(kernel, nodeId, StyleProp.ALIGN_SELF, self);
      return;
    }
    case 'verticalAlignment': {
      const a = String(value).trim().toLowerCase();
      const self =
        a === 'top' || a === 'start'
          ? AlignSelf.FLEX_START
          : a === 'middle' || a === 'center'
            ? AlignSelf.CENTER
            : a === 'bottom' || a === 'end'
              ? AlignSelf.FLEX_END
              : a === 'stretch'
                ? AlignSelf.STRETCH
                : undefined;
      if (self !== undefined) setStyleI32(kernel, nodeId, StyleProp.ALIGN_SELF, self);
      return;
    }
    case 'columns': {
      const str = convertLegacyGridTracks(value);
      if (str) {
        forwardHeadlessGridTemplate(kernel, nodeId, str);
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS,
          str,
        );
      }
      return;
    }
    case 'rows': {
      const str = convertLegacyGridTracks(value);
      if (str) {
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS,
          str,
        );
      }
      return;
    }
    case 'row':
    case 'rowSpan': {
      const rowVal = norm === 'row' ? value : allProps?.['row'];
      const spanVal = norm === 'rowSpan' ? value : (allProps?.['rowSpan'] ?? allProps?.['row-span']);
      const placement = formatLegacyGridPlacement(rowVal, spanVal);
      if (placement) {
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_ROW,
          placement,
        );
      }
      return;
    }
    case 'col':
    case 'column':
    case 'colSpan':
    case 'columnSpan': {
      const colVal =
        norm === 'col' || norm === 'column'
          ? value
          : (allProps?.['col'] ?? allProps?.['column']);
      const spanVal =
        norm === 'colSpan' || norm === 'columnSpan'
          ? value
          : (allProps?.['colSpan'] ??
              allProps?.['col-span'] ??
              allProps?.['columnSpan'] ??
              allProps?.['column-span']);
      const placement = formatLegacyGridPlacement(colVal, spanVal);
      if (placement) {
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_COLUMN,
          placement,
        );
      }
      return;
    }
    case 'flexWrap': {
      const m = typeof value === 'number' ? value : FLEX_WRAP[String(value).trim().toLowerCase()];
      if (m !== undefined) setStyleI32(kernel, nodeId, StyleProp.FLEX_WRAP, m);
      return;
    }
    case 'justifyContent': {
      const m = typeof value === 'number' ? value : JUSTIFY[String(value).trim().toLowerCase()];
      if (m !== undefined) setStyleI32(kernel, nodeId, StyleProp.JUSTIFY_CONTENT, m);
      return;
    }
    case 'alignItems': {
      const m = typeof value === 'number' ? value : ALIGN[String(value).trim().toLowerCase()];
      if (m !== undefined) setStyleI32(kernel, nodeId, StyleProp.ALIGN_ITEMS, m);
      return;
    }
    case 'alignSelf': {
      const m = typeof value === 'number' ? value : ALIGN_SELF[String(value).trim().toLowerCase()];
      if (m !== undefined) setStyleI32(kernel, nodeId, StyleProp.ALIGN_SELF, m);
      return;
    }
    case 'position': {
      const m =
        typeof value === 'number'
          ? value
          : String(value).trim().toLowerCase() === 'absolute'
            ? PositionType.ABSOLUTE
            : PositionType.RELATIVE;
      setStyleI32(kernel, nodeId, StyleProp.POSITION_TYPE, m);
      return;
    }
    case 'gridTemplateColumns': {
      const str = String(value).trim();
      if (str) {
        forwardHeadlessGridTemplate(kernel, nodeId, str);
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS,
          str,
        );
      }
      return;
    }
    case 'gridTemplateRows': {
      const str = String(value).trim();
      if (str) {
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS,
          str,
        );
      }
      return;
    }
    case 'gridColumn': {
      const str = String(value).trim();
      if (str) {
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_COLUMN,
          str,
        );
      }
      return;
    }
    case 'gridRow': {
      const str = String(value).trim();
      if (str) {
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_ROW,
          str,
        );
      }
      return;
    }
    case 'gridAutoFlow': {
      const str = String(value).trim();
      if (str) {
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_AUTO_FLOW,
          str,
        );
      }
      return;
    }
    case 'gridAutoRows': {
      const str = String(value).trim();
      if (str) {
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_AUTO_ROWS,
          str,
        );
      }
      return;
    }
    case 'gridAutoColumns': {
      const str = String(value).trim();
      if (str) {
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_AUTO_COLUMNS,
          str,
        );
      }
      return;
    }
    case 'boxShadow': {
      const str = String(value).trim();
      if (str) {
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.BOX_SHADOW,
          str,
        );
      }
      return;
    }
    case 'overflow': {
      const str = String(value).trim().toLowerCase();
      if (str) {
        setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, str);
        setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, str);
        if (str === 'hidden' || str === 'clip') setHostClip(kernel, nodeId, true);
      }
      return;
    }
    case 'overflowX': {
      const str = String(value).trim().toLowerCase();
      if (str) {
        setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, str);
      }
      return;
    }
    case 'overflowY': {
      const str = String(value).trim().toLowerCase();
      if (str) {
        setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, str);
      }
      return;
    }
    case 'padding': {
      const edges = parseEdgeShorthand(value);
      if (edges) {
        for (const e of edges) {
          setStyleEdgesF32(kernel, nodeId, StyleProp.PADDING, e.amount, e.edge);
        }
      }
      return;
    }
    case 'paddingTop':
    case 'paddingRight':
    case 'paddingBottom':
    case 'paddingLeft':
    case 'paddingHorizontal':
    case 'paddingVertical': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        const edge =
          norm === 'paddingTop'
            ? EdgeMask.TOP
            : norm === 'paddingRight'
              ? EdgeMask.RIGHT
              : norm === 'paddingBottom'
                ? EdgeMask.BOTTOM
                : norm === 'paddingLeft'
                  ? EdgeMask.LEFT
                  : norm === 'paddingHorizontal'
                    ? EdgeMask.HORIZONTAL
                    : EdgeMask.VERTICAL;
        setStyleEdgesF32(kernel, nodeId, StyleProp.PADDING, n, edge);
      }
      return;
    }
    case 'margin': {
      const edges = parseEdgeShorthand(value);
      if (edges) {
        for (const e of edges) {
          setStyleEdgesF32(kernel, nodeId, StyleProp.MARGIN, e.amount, e.edge);
        }
      }
      return;
    }
    case 'marginTop':
    case 'marginRight':
    case 'marginBottom':
    case 'marginLeft':
    case 'marginHorizontal':
    case 'marginVertical': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        const edge =
          norm === 'marginTop'
            ? EdgeMask.TOP
            : norm === 'marginRight'
              ? EdgeMask.RIGHT
              : norm === 'marginBottom'
                ? EdgeMask.BOTTOM
                : norm === 'marginLeft'
                  ? EdgeMask.LEFT
                  : norm === 'marginHorizontal'
                    ? EdgeMask.HORIZONTAL
                    : EdgeMask.VERTICAL;
        setStyleEdgesF32(kernel, nodeId, StyleProp.MARGIN, n, edge);
      }
      return;
    }
    case 'backgroundColor':
    case 'background': {
      const rgba = parseRgba(value);
      if (rgba !== null) {
        setHostBgColor(kernel, nodeId, rgba);
      } else if (typeof value === 'string' && value.trim().length > 0) {
        setWidgetStringProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.BACKGROUND,
          value.trim(),
        );
      }
      return;
    }
    case 'opacity': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setHostOpacity(kernel, nodeId, n);
      return;
    }
    case 'visibility': {
      const vis =
        typeof value === 'number'
          ? (value as HostVisibility)
          : VISIBILITY[String(value).trim().toLowerCase()];
      if (vis !== undefined) setHostVisibility(kernel, nodeId, vis);
      return;
    }
    case 'clip':
      setHostClip(kernel, nodeId, Boolean(value));
      return;
    case 'text':
    case 'textContent': {
      const textVal = String(value);
      if (opcode === WidgetOpcode.INPUT) {
        setWidgetStringProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.TEXT, textVal);
      } else {
        const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        setWidgetStringProp(kernel, nodeId, textOp, 1, textVal);
      }
      return;
    }
    case 'value': {
      if (opcode === WidgetOpcode.INPUT) {
        setWidgetStringProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.TEXT, String(value));
      } else if (opcode === WidgetOpcode.SLIDER) {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) {
          setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.VALUE, f32ToU32(n));
        }
      }
      return;
    }
    case 'hint':
    case 'placeholder': {
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.HINT, String(value));
      return;
    }
    case 'keyboardType': {
      const k =
        typeof value === 'number'
          ? value
          : (KEYBOARD_TYPE_MAP[String(value).trim().toLowerCase()] ?? 0);
      setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.KEYBOARD_TYPE, (k | 0) >>> 0);
      return;
    }
    case 'secure': {
      setWidgetProp(
        kernel,
        nodeId,
        WidgetOpcode.INPUT,
        INPUT_WIDGET_PROPS.SECURE,
        parseBoolAttr(value) ? 1 : 0,
      );
      return;
    }
    case 'editable': {
      setWidgetProp(
        kernel,
        nodeId,
        WidgetOpcode.INPUT,
        INPUT_WIDGET_PROPS.EDITABLE,
        parseBoolAttr(value) ? 1 : 0,
      );
      return;
    }
    case 'maxLength': {
      const n = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
      if (Number.isFinite(n)) {
        setWidgetProp(
          kernel,
          nodeId,
          WidgetOpcode.INPUT,
          INPUT_WIDGET_PROPS.MAX_LENGTH,
          Math.max(0, n) >>> 0,
        );
      }
      return;
    }
    case 'focus': {
      setWidgetProp(
        kernel,
        nodeId,
        WidgetOpcode.INPUT,
        INPUT_WIDGET_PROPS.FOCUS,
        parseBoolAttr(value) ? 1 : 0,
      );
      return;
    }
    case 'placeholderColor':
    case 'hintColor': {
      const rgba = parseRgba(value);
      if (rgba !== null) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.HINT_COLOR, rgba);
      }
      return;
    }
    case 'checked': {
      setWidgetProp(
        kernel,
        nodeId,
        WidgetOpcode.SWITCH,
        SWITCH_WIDGET_PROPS.CHECKED,
        parseBoolAttr(value) ? 1 : 0,
      );
      return;
    }
    case 'offBackgroundColor':
    case 'offColor': {
      const rgba = parseRgba(value);
      if (rgba !== null) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.OFF_COLOR, rgba);
      }
      return;
    }
    case 'minValue':
    case 'min': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.MIN_VALUE, f32ToU32(n));
      }
      return;
    }
    case 'maxValue':
    case 'max': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.MAX_VALUE, f32ToU32(n));
      }
      return;
    }
    case 'step': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.STEP, f32ToU32(n));
      }
      return;
    }
    case 'enabled':
    case 'isEnabled': {
      const flag = parseBoolAttr(value) ? 1 : 0;
      if (opcode === WidgetOpcode.SWITCH) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.ENABLED, flag);
      } else if (opcode === WidgetOpcode.SLIDER) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.ENABLED, flag);
      } else if (opcode === WidgetOpcode.INPUT) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.EDITABLE, flag);
      }
      return;
    }
    case 'fontSize': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        if (opcode === WidgetOpcode.INPUT) {
          setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.FONT_SIZE, f32ToU32(n));
        } else {
          const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
          setWidgetProp(kernel, nodeId, textOp, 2, f32ToU32(n));
        }
      }
      return;
    }
    case 'color': {
      const rgba = parseRgba(value);
      if (rgba !== null) {
        if (opcode === WidgetOpcode.INPUT) {
          setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.COLOR, rgba);
        } else if (opcode === WidgetOpcode.SWITCH) {
          setWidgetProp(kernel, nodeId, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.COLOR, rgba);
        } else if (opcode === WidgetOpcode.SLIDER) {
          setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.COLOR, rgba);
        } else {
          const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
          setWidgetProp(kernel, nodeId, textOp, 3, rgba);
        }
      }
      return;
    }
    case 'textAlign':
    case 'textAlignment': {
      const align =
        typeof value === 'number'
          ? value
          : TEXT_ALIGN[String(value).trim().toLowerCase()];
      if (align !== undefined) {
        const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        setWidgetProp(kernel, nodeId, textOp, 4, (align | 0) >>> 0);
      }
      return;
    }
    case 'textWrap': {
      const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
      setWidgetProp(kernel, nodeId, textOp, 5, parseBoolAttr(value) ? 0 : 1);
      return;
    }
    case 'maxLines': {
      const n = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
      if (Number.isFinite(n)) {
        const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        setWidgetProp(kernel, nodeId, textOp, 5, (n | 0) >>> 0);
      }
      return;
    }
    case 'bold': {
      const isBold = parseBoolAttr(value);
      const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
      setWidgetProp(kernel, nodeId, textOp, 6, isBold ? 1 : 0);
      return;
    }
    case 'fontWeight': {
      const s = String(value).trim().toLowerCase();
      const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
      const parsed = Number.parseInt(s, 10);
      if (Number.isFinite(parsed) && parsed >= 100 && parsed <= 900) {
        setWidgetProp(kernel, nodeId, textOp, 6, parsed >>> 0);
      } else {
        const isBold = s === 'bold' || s === 'semibold';
        setWidgetProp(kernel, nodeId, textOp, 6, isBold ? 1 : 0);
      }
      return;
    }
    case 'src':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.IMAGE, 1, String(value));
      return;
    case 'stretch':
    case 'objectFit': {
      const raw = String(value).trim();
      const stretch =
        typeof value === 'number'
          ? value
          : (IMAGE_STRETCH[raw] ?? IMAGE_STRETCH[raw.toLowerCase()]);
      if (stretch !== undefined) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.IMAGE, 2, (stretch | 0) >>> 0);
      }
      return;
    }
    case 'tintColor': {
      const rgba = parseRgba(value);
      if (rgba !== null) setWidgetProp(kernel, nodeId, WidgetOpcode.IMAGE, 3, rgba);
      return;
    }
    case 'cornerRadius':
    case 'borderRadius': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        setWidgetProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.BORDER_RADIUS,
          f32ToU32(n),
        );
      }
      return;
    }
    case 'borderWidth': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        setWidgetProp(
          kernel,
          nodeId,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.BORDER_WIDTH,
          f32ToU32(n),
        );
      }
      return;
    }
    case 'borderColor': {
      const rgba = parseRgba(value);
      if (rgba !== null) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_COLOR, rgba);
      }
      return;
    }
    case 'border': {
      if (typeof value === 'string') {
        const parts = value.trim().split(/\s+/);
        for (const part of parts) {
          const rgba = parseRgba(part);
          if (rgba !== null) {
            setWidgetProp(
              kernel,
              nodeId,
              WidgetOpcode.VIEW,
              MASON_VIEW_STYLE_PROPS.BORDER_COLOR,
              rgba,
            );
            continue;
          }
          const width = Number.parseFloat(part);
          if (Number.isFinite(width)) {
            setWidgetProp(
              kernel,
              nodeId,
              WidgetOpcode.VIEW,
              MASON_VIEW_STYLE_PROPS.BORDER_WIDTH,
              f32ToU32(width),
            );
          }
        }
      }
      return;
    }
    case 'accessible':
    case 'accessibilityEnabled': {
      setHostA11yI32(kernel, nodeId, A11yProp.ENABLED, parseBoolAttr(value) ? 1 : 0);
      return;
    }
    case 'accessibilityHidden':
    case 'ariaHidden': {
      setHostA11yI32(kernel, nodeId, A11yProp.HIDDEN, parseBoolAttr(value) ? 1 : 0);
      return;
    }
    case 'accessibilityRole':
    case 'role': {
      const role =
        typeof value === 'number'
          ? value
          : (A11Y_ROLE_MAP[String(value).trim().toLowerCase()] ?? A11yRole.NONE);
      setHostA11yI32(kernel, nodeId, A11yProp.ROLE, role);
      return;
    }
    case 'accessibilityState': {
      const state =
        typeof value === 'number'
          ? value
          : (A11Y_STATE_MAP[String(value).trim().toLowerCase()] ?? A11yState.NORMAL);
      setHostA11yI32(kernel, nodeId, A11yProp.STATE, state);
      return;
    }
    case 'accessibilityLiveRegion':
    case 'ariaLive': {
      const live =
        typeof value === 'number'
          ? value
          : (A11Y_LIVE_MAP[String(value).trim().toLowerCase()] ?? A11yLiveRegion.NONE);
      setHostA11yI32(kernel, nodeId, A11yProp.LIVE_REGION, live);
      return;
    }
    case 'accessibilityHeading': {
      setHostA11yI32(kernel, nodeId, A11yProp.HEADING, parseBoolAttr(value) ? 1 : 0);
      return;
    }
    case 'accessibilityLabel':
    case 'ariaLabel': {
      setHostA11yStr(kernel, nodeId, A11yProp.LABEL, String(value));
      return;
    }
    case 'accessibilityHint': {
      setHostA11yStr(kernel, nodeId, A11yProp.HINT, String(value));
      return;
    }
    case 'accessibilityValue': {
      setHostA11yStr(kernel, nodeId, A11yProp.VALUE, String(value));
      return;
    }
    case 'accessibilityIdentifier':
    case 'testId':
    case 'testID': {
      setHostA11yStr(kernel, nodeId, A11yProp.IDENTIFIER, String(value));
      return;
    }
  }
}

function isInteractiveClickable(props: Record<string, unknown>): boolean {
  return (
    typeof props['onTap'] === 'function' ||
    typeof props['onClick'] === 'function' ||
    typeof props['tap'] === 'function'
  );
}

function isEventHandlerPropKey(key: string): boolean {
  if (key === 'tap') return true;
  if (key.length <= 2 || !key.startsWith('on')) return false;
  const code = key.charCodeAt(2);
  return code >= 65 && code <= 90;
}

interface StyleDiffPayload {
  readonly removed: readonly string[];
  readonly changed: ReadonlyArray<readonly [string, unknown]>;
}

function diffStyleObjects(
  oldStyle: unknown,
  newStyle: unknown,
): StyleDiffPayload | null {
  const prev =
    typeof oldStyle === 'object' && oldStyle !== null
      ? (oldStyle as Record<string, unknown>)
      : null;
  const next =
    typeof newStyle === 'object' && newStyle !== null
      ? (newStyle as Record<string, unknown>)
      : null;
  if (prev === next) return null;

  const removed: string[] = [];
  const changed: Array<readonly [string, unknown]> = [];

  if (prev) {
    for (const k of Object.keys(prev)) {
      if (prev[k] !== undefined && (!next || next[k] === undefined)) {
        removed.push(k);
      }
    }
  }
  if (next) {
    for (const k of Object.keys(next)) {
      const nv = next[k];
      if (nv === undefined) continue;
      const pv = prev ? prev[k] : undefined;
      if (!Object.is(pv, nv)) {
        changed.push([k, nv]);
      }
    }
  }

  if (removed.length === 0 && changed.length === 0) {
    return null;
  }
  return { removed, changed };
}

export interface NsReactHostConfig {
  readonly rendererVersion: string;
  readonly rendererPackageName: string;
  readonly extraDevToolsConfig: null;
  readonly supportsMutation: true;
  readonly supportsPersistence: false;
  readonly supportsHydration: false;
  readonly isPrimaryRenderer: true;
  readonly supportsMicrotasks: true;
  readonly warnsIfNotActing: false;
  readonly noTimeout: -1;
  readonly NotPendingTransition: null;
  readonly HostTransitionContext: Context<null>;
  readonly lastFlushMs: number;
  readonly lastFlushUs: number;
  readonly lastFlushed: number;
  readonly totalFlushed: number;
  readonly flushCount: number;
  readonly activeNodeCount: number;
  now(): number;
  bindToConsole(methodName: string, args: unknown[], badgeName: string): () => void;
  scheduleTimeout(fn: (...args: unknown[]) => unknown, delay?: number): NsReactTimeoutHandle;
  cancelTimeout(id: NsReactTimeoutHandle): void;
  scheduleMicrotask(fn: () => unknown): void;
  setCurrentUpdatePriority(newPriority: number): void;
  getCurrentUpdatePriority(): number;
  resolveUpdatePriority(): number;
  resetFormInstance(form: NsReactInstance): void;
  requestPostPaintCallback(callback: (time: number) => void): void;
  shouldAttemptEagerTransition(): boolean;
  trackSchedulerEvent(): void;
  resolveEventType(): null | string;
  resolveEventTimeStamp(): number;
  maySuspendCommit(type: string, props: Record<string, unknown>): boolean;
  maySuspendCommitOnUpdate(
    type: string,
    oldProps: Record<string, unknown>,
    newProps: Record<string, unknown>,
  ): boolean;
  maySuspendCommitInSyncRender(type: string, props: Record<string, unknown>): boolean;
  preloadInstance(
    instance: NsReactInstance,
    type: string,
    props: Record<string, unknown>,
  ): boolean;
  startSuspendingCommit(): null;
  suspendInstance(
    state: null,
    instance: NsReactInstance,
    type: string,
    props: Record<string, unknown>,
  ): void;
  suspendOnActiveViewTransition(state: null, rootContainer: NsReactContainer): void;
  waitForCommitToBeReady(state: null, timeoutOffset: number): null;
  getSuspendedCommitReason(state: null, rootContainer: NsReactContainer): null;
  getPublicInstance(instance: NsReactInstance): NsReactInstance;
  createContainer(viewport?: { width: number; height: number }): NsReactContainer;
  getRootHostContext(rootContainer?: NsReactContainer): Record<string, never>;
  getChildHostContext(
    parentContext: Record<string, never>,
    type?: string,
    rootContainer?: NsReactContainer,
  ): Record<string, never>;
  shouldSetTextContent(type: string, props: Record<string, unknown>): boolean;
  resetTextContent(instance: NsReactInstance): void;
  createInstance(
    type: string,
    props: Record<string, unknown>,
    rootContainer?: NsReactContainer,
  ): NsReactInstance;
  createTextInstance(text: string, rootContainer?: NsReactContainer): NsReactInstance;
  appendInitialChild(parent: NsReactInstance, child: NsReactInstance): void;
  appendChild(parent: NsReactInstance, child: NsReactInstance): void;
  appendChildToContainer(container: NsReactContainer, child: NsReactInstance): void;
  insertBefore(parent: NsReactInstance, child: NsReactInstance, beforeChild: NsReactInstance): void;
  insertInContainerBefore(
    container: NsReactContainer,
    child: NsReactInstance,
    beforeChild: NsReactInstance,
  ): void;
  removeChild(parent: NsReactInstance, child: NsReactInstance): void;
  removeChildFromContainer(container: NsReactContainer, child: NsReactInstance): void;
  clearContainer(container: NsReactContainer): void;
  detachDeletedInstance(node: NsReactInstance): void;
  diffProps(
    type: string,
    oldProps: Record<string, unknown>,
    newProps: Record<string, unknown>,
  ): NsReactUpdatePayload | null;
  commitUpdate(
    instance: NsReactInstance,
    type: string,
    prevProps: Record<string, unknown>,
    nextProps: Record<string, unknown>,
    internalHandle?: unknown,
  ): void;
  commitTextUpdate(textInstance: NsReactInstance, oldText: string, newText: string): void;
  commitMount(instance: NsReactInstance, type: string, props: Record<string, unknown>): void;
  hideInstance(instance: NsReactInstance): void;
  unhideInstance(instance: NsReactInstance, props: Record<string, unknown>): void;
  hideTextInstance(textInstance: NsReactInstance): void;
  unhideTextInstance(textInstance: NsReactInstance, text: string): void;
  prepareForCommit(container?: NsReactContainer): null;
  resetAfterCommit(container: NsReactContainer): number;
  finalizeInitialChildren(): false;
  preparePortalMount(container: NsReactContainer): void;
  beforeActiveInstanceBlur(): void;
  afterActiveInstanceBlur(): void;
  prepareScopeUpdate(scopeInstance: unknown, instance: unknown): void;
  getInstanceFromScope(scopeInstance: unknown): null;
  getInstanceFromNode(node: unknown): null;
  // Live node, clickability, event & telemetry ops
  getNodeById(nodeId: NodeId): NsReactInstance | undefined;
  getActiveNodeCount(): number;
  flushClickableChanges(): void;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
  // Universal host convenience ops
  createElement(type: string, props?: Record<string, unknown>): NsReactInstance;
  createTextNode(text: string): NsReactInstance;
  insertNode(parent: NsReactInstance, child: NsReactInstance, anchor?: NsReactInstance): void;
  removeNode(parent: NsReactInstance, child: NsReactInstance): void;
  setProp(instance: NsReactInstance, name: string, value: unknown): void;
  flush(): number;
}

/**
 * Creates a React 19 Custom Reconciler (`react-reconciler@0.34.x`) mutation host config
 * backed directly by `@ns-experiment/kernel` SAB intrinsics with zero browser DOM dependencies.
 */
export function createNsReactHostConfig(
  kernel: Kernel,
  options: NsReactHostConfigOptions = {},
): NsReactHostConfig {
  ensureReactTimers();

  if (options.backend !== undefined) {
    setDefaultLayoutBackend(options.backend);
  }

  const tagMap: Record<string, number> = {
    ...TAG_OPCODES,
    ...(options.customTags ?? {}),
  };

  const nodesById = new Map<NodeId, NsReactInstance>();
  const destroyedIds = new Set<NodeId>();
  const activeClickable = new Set<NodeId>();
  const pendingClickable = new Map<NodeId, boolean>();
  const absoluteLayoutNodes = new WeakSet<NsReactInstance>();
  const hostTransitionContext = createContext<null>(null);

  let _currentUpdatePriority: number = NoEventPriority;
  let _lastFlushMs = 0;
  let _lastFlushed = 0;
  let _totalFlushed = 0;
  let _flushCount = 0;

  const resolveTagOpcode = (type: string): number => {
    return tagMap[type] ?? tagMap[type.toLowerCase()] ?? WidgetOpcode.VIEW;
  };

  const syncClickableState = (instance: NsReactInstance): void => {
    if (destroyedIds.has(instance.id)) return;
    const clickable = isInteractiveClickable(instance.props);
    const wasClickable = activeClickable.has(instance.id);
    if (clickable !== wasClickable) {
      if (clickable) {
        activeClickable.add(instance.id);
      } else {
        activeClickable.delete(instance.id);
      }
      pendingClickable.set(instance.id, clickable);
    }
  };

  const flushClickableChanges = (): void => {
    if (pendingClickable.size === 0) return;
    const entries = [...pendingClickable.entries()];
    pendingClickable.clear();
    if (!options.onNodeClickableChange) return;
    for (const [nodeId, clickable] of entries) {
      if (nodesById.has(nodeId)) {
        options.onNodeClickableChange(nodeId, clickable);
      }
    }
  };

  const destroySubtree = (node: NsReactInstance): void => {
    if (node.children.length > 0) {
      const childrenCopy = [...node.children];
      node.children.length = 0;
      for (const child of childrenCopy) {
        child.parent = null;
        destroySubtree(child);
      }
    }
    nodesById.delete(node.id);
    activeClickable.delete(node.id);
    pendingClickable.delete(node.id);
    if (!destroyedIds.has(node.id)) {
      destroyedIds.add(node.id);
      destroyNode(kernel, node.id);
    }
  };

  const shouldSetTextContent = (type: string, props: Record<string, unknown>): boolean => {
    const opcode = resolveTagOpcode(type);
    return isTextAggregatingOpcode(opcode) && isDirectTextChildren(props['children']);
  };

  const attachChild = (
    parent: NsReactInstance,
    child: NsReactInstance,
    anchor?: NsReactInstance,
  ): void => {
    if (child.parent) {
      const idx = child.parent.children.indexOf(child);
      if (idx !== -1) child.parent.children.splice(idx, 1);
    }
    child.parent = parent;
    if (absoluteLayoutNodes.has(parent) && !hasExplicitPosition(child.props)) {
      setStyleI32(kernel, child.id, StyleProp.POSITION_TYPE, PositionType.ABSOLUTE);
    }
    if (anchor) {
      const idx = parent.children.indexOf(anchor);
      if (idx !== -1) {
        parent.children.splice(idx, 0, child);
        insertBefore(kernel, parent.id, child.id, anchor.id);
        return;
      }
    }
    parent.children.push(child);
    appendChild(kernel, parent.id, child.id);
  };

  const detachAndDestroy = (parent: NsReactInstance, child: NsReactInstance): void => {
    const idx = parent.children.indexOf(child);
    if (idx !== -1) parent.children.splice(idx, 1);
    child.parent = null;
    removeChild(kernel, parent.id, child.id);
    destroySubtree(child);
  };

  const createInstance = (
    type: string,
    props: Record<string, unknown> = {},
  ): NsReactInstance => {
    const opcode = resolveTagOpcode(type);
    const backendSpec = props['backend'] as LayoutBackendSpec | undefined;
    const backendId = backendSpec !== undefined ? resolveLayoutBackendId(backendSpec) : 0;
    const flags = backendId !== 0 ? encodeCreateNodeFlags(backendId) : 0;
    const id = createNode(kernel, opcode, flags);
    const instance: NsReactInstance = {
      id,
      opcode,
      type,
      isText: opcode === WidgetOpcode.TEXT,
      backendId,
      parent: null,
      children: [],
      // React props are immutable; keep the reference instead of copying per instance.
      props,
    };
    nodesById.set(id, instance);

    const legacyKind = applyLegacyContainerDefaults(kernel, id, type);
    if (legacyKind === LegacyLayoutKind.ABSOLUTE) {
      absoluteLayoutNodes.add(instance);
    }

    for (const [k, v] of Object.entries(props)) {
      if (k === 'backend') continue;
      applyReactProp(kernel, id, opcode, k, v, props);
    }
    if (
      isTextAggregatingOpcode(opcode) &&
      props['text'] === undefined &&
      props['textContent'] === undefined &&
      isDirectTextChildren(props['children'])
    ) {
      const content = extractDirectTextChildren(props['children']);
      instance.text = content;
      setWidgetStringProp(kernel, id, opcode, 1, content);
    } else if (
      isTextAggregatingOpcode(opcode) &&
      (props['text'] !== undefined || props['textContent'] !== undefined)
    ) {
      instance.text = String(props['text'] ?? props['textContent'] ?? '');
    } else if (
      opcode === WidgetOpcode.INPUT &&
      (props['text'] !== undefined || props['value'] !== undefined)
    ) {
      instance.text = String(props['text'] ?? props['value'] ?? '');
    }

    syncClickableState(instance);
    return instance;
  };

  const createTextInstance = (text: string): NsReactInstance => {
    const id = createNode(kernel, WidgetOpcode.TEXT);
    setWidgetStringProp(kernel, id, WidgetOpcode.TEXT, 1, text);
    const instance: NsReactInstance = {
      id,
      opcode: WidgetOpcode.TEXT,
      type: '#text',
      isText: true,
      parent: null,
      children: [],
      props: {},
      text,
    };
    nodesById.set(id, instance);
    return instance;
  };

  const flushKernelWithTelemetry = (container?: NsReactContainer, force = false): number => {
    if (!force && kernel.ring.available === 0 && pendingClickable.size === 0) {
      return 0;
    }
    if (container?.viewport && kernel.ring.available > 0) {
      computeLayout(kernel, container.root.id, container.viewport.width, container.viewport.height);
    }
    const t0 = nowMs();
    const drained = kernel.ring.available > 0 ? flush(kernel) : 0;
    _lastFlushMs = Math.max(0, nowMs() - t0);
    flushClickableChanges();
    if (drained > 0 || force) {
      _lastFlushed = drained;
      _totalFlushed += drained;
      _flushCount++;
      options.onAfterFlush?.(drained);
    }
    return drained;
  };

  const dispatchNodeEvent = (
    nodeId: NodeId,
    eventName: string,
    event: unknown = { nodeId, eventName },
  ): boolean => {
    const instance = nodesById.get(nodeId);
    if (!instance || destroyedIds.has(nodeId)) return false;

    const handlerNames: string[] = [];
    if (eventName === 'tap') {
      handlerNames.push('onTap', 'onClick', 'tap');
    } else if (eventName === 'click') {
      handlerNames.push('onClick', 'onTap', 'tap');
    } else if (eventName === 'textChange') {
      handlerNames.push('onTextChange', 'onInput');
    } else if (eventName === 'input') {
      handlerNames.push('onInput', 'onTextChange');
    } else if (eventName === 'returnPress') {
      handlerNames.push('onReturnPress');
    } else if (eventName === 'checkedChange') {
      handlerNames.push('onCheckedChange');
    } else if (eventName === 'valueChange') {
      handlerNames.push('onValueChange');
    } else if (eventName.length > 0) {
      handlerNames.push(`on${eventName[0]!.toUpperCase()}${eventName.slice(1)}`);
    }

    let handled = false;
    for (const propName of handlerNames) {
      const fn = instance.props[propName];
      if (typeof fn === 'function') {
        (fn as (ev: unknown) => void)(event);
        handled = true;
      }
    }
    return handled;
  };

  const diffProps = (
    type: string,
    oldProps: Record<string, unknown>,
    newProps: Record<string, unknown>,
  ): NsReactUpdatePayload | null => {
    const changes: Array<readonly [string, unknown]> = [];
    let hasEventClosureUpdate = false;
    for (const [k, v] of Object.entries(newProps)) {
      if (k === 'children' || k === 'key' || k === 'ref' || k === 'backend') continue;
      const prev = oldProps[k];
      if (Object.is(prev, v)) continue;
      if (k === 'style') {
        const styleDiff = diffStyleObjects(prev, v);
        if (styleDiff) {
          changes.push(['__styleDiff', styleDiff]);
        }
        continue;
      }
      if (isEventHandlerPropKey(k)) {
        hasEventClosureUpdate = true;
        continue;
      }
      changes.push([k, v]);
    }
    for (const k of Object.keys(oldProps)) {
      if (k === 'children' || k === 'key' || k === 'ref' || k === 'backend' || k in newProps) continue;
      if (k === 'style') {
        const styleDiff = diffStyleObjects(oldProps[k], undefined);
        if (styleDiff) {
          changes.push(['__styleDiff', styleDiff]);
        }
      } else if (isEventHandlerPropKey(k)) {
        hasEventClosureUpdate = true;
      }
    }
    if (
      shouldSetTextContent(type, newProps) &&
      newProps['text'] === undefined &&
      newProps['textContent'] === undefined
    ) {
      const prevText = shouldSetTextContent(type, oldProps)
        ? extractDirectTextChildren(oldProps['children'])
        : undefined;
      const nextText = extractDirectTextChildren(newProps['children']);
      if (prevText !== nextText) {
        changes.push(['text', nextText]);
      }
    }
    if (hasEventClosureUpdate && changes.length === 0) {
      changes.push(['__eventsOnly', true]);
    }
    return changes.length > 0 ? changes : null;
  };

  const scheduleMicrotask = (fn: () => unknown): void => {
    if (typeof queueMicrotask === 'function') {
      queueMicrotask(() => {
        fn();
      });
    } else {
      Promise.resolve().then(() => {
        fn();
      });
    }
  };

  return {
    rendererVersion: '0.1.0',
    rendererPackageName: '@ns-experiment/react',
    extraDevToolsConfig: null,
    supportsMutation: true,
    supportsPersistence: false,
    supportsHydration: false,
    isPrimaryRenderer: true,
    supportsMicrotasks: true,
    warnsIfNotActing: false,
    noTimeout: -1,
    NotPendingTransition: null,
    HostTransitionContext: hostTransitionContext,

    get lastFlushMs(): number {
      return _lastFlushMs;
    },
    get lastFlushUs(): number {
      return Math.round(_lastFlushMs * 1000);
    },
    get lastFlushed(): number {
      return _lastFlushed;
    },
    get totalFlushed(): number {
      return _totalFlushed;
    },
    get flushCount(): number {
      return _flushCount;
    },
    get activeNodeCount(): number {
      return nodesById.size;
    },

    now: nowMs,

    bindToConsole(methodName: string, args: unknown[], _badgeName: string): () => void {
      const fn = (console as unknown as Record<string, unknown>)[methodName];
      if (typeof fn === 'function') {
        return () => {
          (fn as (...a: unknown[]) => void).apply(console, args);
        };
      }
      return () => {
        console.log(...args);
      };
    },

    scheduleTimeout(fn: (...args: unknown[]) => unknown, delay?: number): NsReactTimeoutHandle {
      ensureReactTimers();
      return setTimeout(fn, delay ?? 0);
    },

    cancelTimeout(id: NsReactTimeoutHandle): void {
      if (id !== -1) {
        clearTimeout(id as ReturnType<typeof setTimeout>);
      }
    },

    scheduleMicrotask,

    setCurrentUpdatePriority(newPriority: number): void {
      _currentUpdatePriority = newPriority;
    },

    getCurrentUpdatePriority(): number {
      return _currentUpdatePriority;
    },

    resolveUpdatePriority(): number {
      return _currentUpdatePriority !== NoEventPriority
        ? _currentUpdatePriority
        : DefaultEventPriority;
    },

    resetFormInstance(): void {},

    requestPostPaintCallback(callback: (time: number) => void): void {
      scheduleMicrotask(() => callback(nowMs()));
    },

    shouldAttemptEagerTransition: () => false,
    trackSchedulerEvent(): void {},
    resolveEventType: () => null,
    resolveEventTimeStamp: () => -1.1,
    maySuspendCommit: () => false,
    maySuspendCommitOnUpdate: () => false,
    maySuspendCommitInSyncRender: () => false,
    preloadInstance: () => true,
    startSuspendingCommit: () => null,
    suspendInstance(): void {},
    suspendOnActiveViewTransition(): void {},
    waitForCommitToBeReady: () => null,
    getSuspendedCommitReason: () => null,

    getPublicInstance(instance: NsReactInstance): NsReactInstance {
      return instance;
    },

    createContainer(viewport?: { width: number; height: number }): NsReactContainer {
      const root = createInstance('view', {});
      setRoot(kernel, root.id);
      return { root, viewport };
    },

    getRootHostContext: () => ({}),
    getChildHostContext: (ctx) => ctx,
    shouldSetTextContent,

    resetTextContent(instance: NsReactInstance): void {
      if (isTextAggregatingOpcode(instance.opcode)) {
        instance.text = '';
        setWidgetStringProp(kernel, instance.id, instance.opcode, 1, '');
      }
    },

    createInstance,
    createTextInstance,

    appendInitialChild(parent, child) {
      attachChild(parent, child);
    },
    appendChild(parent, child) {
      attachChild(parent, child);
    },
    appendChildToContainer(container, child) {
      attachChild(container.root, child);
    },
    insertBefore(parent, child, beforeChild) {
      attachChild(parent, child, beforeChild);
    },
    insertInContainerBefore(container, child, beforeChild) {
      attachChild(container.root, child, beforeChild);
    },
    removeChild(parent, child) {
      detachAndDestroy(parent, child);
    },
    removeChildFromContainer(container, child) {
      detachAndDestroy(container.root, child);
    },

    clearContainer(container: NsReactContainer): void {
      while (container.root.children.length > 0) {
        const child = container.root.children[container.root.children.length - 1]!;
        detachAndDestroy(container.root, child);
      }
    },

    detachDeletedInstance(node: NsReactInstance): void {
      destroySubtree(node);
    },

    diffProps,

    commitUpdate(instance, type, prevProps, nextProps) {
      instance.props = nextProps;
      const updatePayload = diffProps(type, prevProps, nextProps);
      if (updatePayload) {
        for (const [k, v] of updatePayload) {
          if (k === '__eventsOnly') {
            continue;
          }
          if (k === '__styleDiff') {
            const diff = v as StyleDiffPayload;
            for (const removedKey of diff.removed) {
              resetSingleStyleProp(kernel, instance.id, normalizePropKey(removedKey));
            }
            for (const [sk, sv] of diff.changed) {
              applyReactProp(kernel, instance.id, instance.opcode, sk, sv, nextProps);
            }
            continue;
          }
          if (isTextAggregatingOpcode(instance.opcode) && (k === 'text' || k === 'textContent')) {
            instance.text = String(v ?? '');
          } else if (instance.opcode === WidgetOpcode.INPUT && (k === 'text' || k === 'value')) {
            instance.text = String(v ?? '');
          }
          applyReactProp(kernel, instance.id, instance.opcode, k, v, nextProps);
        }
      }
      syncClickableState(instance);
    },

    commitTextUpdate(textInstance, _oldText, newText) {
      textInstance.text = newText;
      setWidgetStringProp(kernel, textInstance.id, WidgetOpcode.TEXT, 1, newText);
    },

    commitMount() {
      // No post-mount imperative action required.
    },

    hideInstance(instance: NsReactInstance): void {
      setHostVisibility(kernel, instance.id, HostVisibility.HIDDEN);
    },

    unhideInstance(instance: NsReactInstance, props: Record<string, unknown>): void {
      const vis =
        props['visibility'] !== undefined
          ? typeof props['visibility'] === 'number'
            ? (props['visibility'] as HostVisibility)
            : (VISIBILITY[String(props['visibility']).trim().toLowerCase()] ?? HostVisibility.VISIBLE)
          : HostVisibility.VISIBLE;
      setHostVisibility(kernel, instance.id, vis);
    },

    hideTextInstance(textInstance: NsReactInstance): void {
      setHostVisibility(kernel, textInstance.id, HostVisibility.HIDDEN);
    },

    unhideTextInstance(textInstance: NsReactInstance, text: string): void {
      textInstance.text = text;
      setWidgetStringProp(kernel, textInstance.id, WidgetOpcode.TEXT, 1, text);
      setHostVisibility(kernel, textInstance.id, HostVisibility.VISIBLE);
    },

    prepareForCommit: () => null,

    resetAfterCommit(container) {
      return flushKernelWithTelemetry(container);
    },

    finalizeInitialChildren: () => false,
    preparePortalMount() {},
    beforeActiveInstanceBlur() {},
    afterActiveInstanceBlur() {},
    prepareScopeUpdate() {},
    getInstanceFromScope: () => null,
    getInstanceFromNode: () => null,

    getNodeById(nodeId: NodeId): NsReactInstance | undefined {
      return nodesById.get(nodeId);
    },
    getActiveNodeCount(): number {
      return nodesById.size;
    },
    flushClickableChanges,
    dispatchNodeEvent,

    createElement: createInstance,
    createTextNode: createTextInstance,
    insertNode: attachChild,
    removeNode: detachAndDestroy,
    setProp(instance, name, value) {
      // Copy-on-write: instance.props may be a frozen React props object.
      instance.props = { ...instance.props, [name]: value };
      if (isTextAggregatingOpcode(instance.opcode) && (name === 'text' || name === 'textContent')) {
        instance.text = String(value ?? '');
      } else if (instance.opcode === WidgetOpcode.INPUT && (name === 'text' || name === 'value')) {
        instance.text = String(value ?? '');
      }
      applyReactProp(kernel, instance.id, instance.opcode, name, value, instance.props);
      syncClickableState(instance);
    },
    flush: () => flushKernelWithTelemetry(),
  };
}

const ReconcilerFactory: typeof ReactReconciler =
  typeof ReactReconciler === 'function'
    ? ReactReconciler
    : (ReactReconciler as unknown as { default: typeof ReactReconciler }).default;

/**
 * Creates a live React 19 renderer root backed by `react-reconciler` and `@ns-experiment/kernel`.
 * Requires zero browser DOM globals (`window` / `document`) and executes directly in Node or V8.
 */
export function createNsReactRoot(
  kernel: Kernel,
  options: NsReactRootOptions = {},
): NsReactRoot {
  ensureReactTimers();

  const hostConfig = createNsReactHostConfig(kernel, options);
  const container = hostConfig.createContainer(options.viewport);

  if (options.viewport) {
    hostConfig.setProp(container.root, 'width', options.viewport.width);
    hostConfig.setProp(container.root, 'height', options.viewport.height);
  }
  if (options.rootProps) {
    for (const [k, v] of Object.entries(options.rootProps)) {
      hostConfig.setProp(container.root, k, v);
    }
  }
  if (options.rootStyle) {
    hostConfig.setProp(container.root, 'style', options.rootStyle);
  }

  const reconciler = ReconcilerFactory<
    string,
    Record<string, unknown>,
    NsReactContainer,
    NsReactInstance,
    NsReactInstance,
    NsReactInstance,
    NsReactInstance,
    NsReactInstance,
    NsReactInstance,
    NsReactInstance,
    Record<string, never>,
    unknown,
    NsReactTimeoutHandle,
    -1,
    null,
    null,
    null,
    unknown,
    unknown,
    unknown
  >(hostConfig);

  const fiberRoot = reconciler.createContainer(
    container,
    options.concurrent === false ? LegacyRoot : ConcurrentRoot,
    null,
    false,
    null,
    'ns-',
    options.onUncaughtError ?? reconciler.defaultOnUncaughtError,
    options.onCaughtError ?? reconciler.defaultOnCaughtError,
    options.onRecoverableError ??
      ((err: unknown) => {
        console.error('[ns-experiment/react] Recoverable error:', err);
      }),
    () => {},
    null,
  );

  const flushAll = (): number => {
    reconciler.flushSyncWork();
    reconciler.flushPassiveEffects();
    return hostConfig.resetAfterCommit(container);
  };

  return {
    container,
    hostConfig,
    render(element: ReactNode): void {
      reconciler.updateContainerSync(element, fiberRoot, null, null);
      reconciler.flushSyncWork();
    },
    unmount(): void {
      reconciler.updateContainerSync(null, fiberRoot, null, null);
      reconciler.flushSyncWork();
      reconciler.flushPassiveEffects();
    },
    flush: flushAll,
    flushSync<R>(fn: () => R): R {
      return reconciler.flushSyncFromReconciler(fn);
    },
  };
}
