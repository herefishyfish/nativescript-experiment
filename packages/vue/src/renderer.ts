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
  NODE_ID_NULL,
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
  createRenderer,
  queuePostFlushCb,
  type App,
  type Component,
  type Renderer,
  type RendererOptions,
} from '@vue/runtime-core';
import {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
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

export type NsVueEventListener = (...args: unknown[]) => unknown;

export interface NsVueNode {
  id: NodeId;
  readonly opcode: number;
  readonly tag: string;
  readonly kind: 'element' | 'text' | 'comment';
  readonly backendId?: number;
  parent: NsVueElement | null;
  text: string;
  destroyed?: boolean;
}

export interface NsVueElement extends NsVueNode {
  readonly kind: 'element';
  readonly children: NsVueNode[];
  readonly props: Record<string, unknown>;
  readonly listeners: Record<string, NsVueEventListener>;
}

export interface NsVueViewport {
  readonly width: number;
  readonly height: number;
}

export interface NsVueRendererConfig {
  /** Optional default layout backend (`'standard'`, `'mason'`, `'yoga'`, or numeric ID). */
  backend?: LayoutBackendSpec | undefined;
  customTags?: Readonly<Record<string, number>> | undefined;
  /** Optional hook notified whenever a host mutation queues SAB commands. */
  onMutate?: (() => void) | undefined;
  /**
   * Optional host hook notified after SAB ring flush whenever a node gains or
   * loses interactive `tap`/`click` listeners (e.g. `NsAndroidRuntime.setNodeClickable`).
   */
  onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined;
}

export interface NsVueAppOptions extends NsVueRendererConfig {
  /** Default viewport dimensions used on mount and reactive layout recomputation. */
  viewport?: NsVueViewport | undefined;
  /** Optional props applied to the synthetic root container View element. */
  rootProps?: Record<string, unknown> | undefined;
  /** Optional props passed to the root Vue component (`createApp(rootComponent, props)`). */
  props?: Record<string, unknown> | undefined;
  /** Automatically flush SAB commands & recompute layout after reactive Vue updates. Default: `true`. */
  autoFlush?: boolean | undefined;
  /** Optional callback invoked after every flush with the number of drained commands. */
  onFlush?: ((drained: number) => void) | undefined;
  /** Alias for `onFlush`, invoked after every flush with the number of drained commands. */
  onAfterFlush?: ((drained: number) => void) | undefined;
  /** Optional pre-created root element & renderer options (used by `createNsVueHostContext`). */
  rootElement?: NsVueElement | undefined;
  ops?: NsVueRendererOptions | undefined;
}

export interface NsVueApp {
  readonly app: App<NsVueElement>;
  readonly root: NsVueElement;
  readonly renderer: Renderer<NsVueElement>;
  readonly ops: NsVueRendererOptions;
  readonly lastFlushMs: number;
  readonly lastFlushUs: number;
  readonly lastFlushed: number;
  readonly totalFlushed: number;
  readonly flushCount: number;
  readonly activeNodeCount: number;
  mount(viewport?: NsVueViewport): number;
  unmount(): number;
  flush(viewport?: NsVueViewport): number;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
}

const TAG_OPCODES: Readonly<Record<string, number>> = {
  ...LEGACY_TAG_OPCODES,

  // Container / View elements (0xA0)
  view: WidgetOpcode.VIEW,
  View: WidgetOpcode.VIEW,
  div: WidgetOpcode.VIEW,
  main: WidgetOpcode.VIEW,
  section: WidgetOpcode.VIEW,
  header: WidgetOpcode.VIEW,
  footer: WidgetOpcode.VIEW,
  nav: WidgetOpcode.VIEW,
  article: WidgetOpcode.VIEW,
  aside: WidgetOpcode.VIEW,

  // Text elements (0xA1)
  text: WidgetOpcode.TEXT,
  Text: WidgetOpcode.TEXT,
  label: WidgetOpcode.TEXT,
  Label: WidgetOpcode.TEXT,
  span: WidgetOpcode.TEXT,
  Span: WidgetOpcode.TEXT,
  p: WidgetOpcode.TEXT,
  h1: WidgetOpcode.TEXT,
  h2: WidgetOpcode.TEXT,
  h3: WidgetOpcode.TEXT,
  h4: WidgetOpcode.TEXT,
  h5: WidgetOpcode.TEXT,
  h6: WidgetOpcode.TEXT,

  // Image elements (0xA2)
  image: WidgetOpcode.IMAGE,
  Image: WidgetOpcode.IMAGE,
  img: WidgetOpcode.IMAGE,
  Img: WidgetOpcode.IMAGE,

  // Scroll containers (0xA3)
  scroll: WidgetOpcode.SCROLL,
  Scroll: WidgetOpcode.SCROLL,
  ScrollView: WidgetOpcode.SCROLL,
  'scroll-view': WidgetOpcode.SCROLL,

  // Interactive Button (0xAA)
  button: WidgetOpcode.BUTTON,
  Button: WidgetOpcode.BUTTON,

  // Native Form Controls (0xA4 Input, 0xAB Switch, 0xAC Slider)
  input: WidgetOpcode.INPUT,
  Input: WidgetOpcode.INPUT,
  TextField: WidgetOpcode.INPUT,
  textfield: WidgetOpcode.INPUT,
  'text-field': WidgetOpcode.INPUT,
  switch: WidgetOpcode.SWITCH,
  Switch: WidgetOpcode.SWITCH,
  slider: WidgetOpcode.SLIDER,
  Slider: WidgetOpcode.SLIDER,

  // Additional standard widget opcodes
  list: 0xa5,
  List: 0xa5,
  canvas: 0xa6,
  Canvas: 0xa6,
  navigation: 0xa7,
  Navigation: 0xa7,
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

function isTextAggregatingOpcode(opcode: number): boolean {
  return opcode === WidgetOpcode.TEXT || opcode === WidgetOpcode.BUTTON;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function normalizeStyleKey(key: string): string {
  return key.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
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
  const rgbaMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(s);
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

function isEventPropKey(key: string): boolean {
  if (key.length <= 2 || !key.startsWith('on')) return false;
  const code = key.charCodeAt(2);
  return code >= 65 && code <= 90;
}

function toEventName(key: string): string {
  return key[2]!.toLowerCase() + key.slice(3);
}

/** Dispatches a named host event (e.g. `'tap'`, `'textChange'`) to listeners registered on `el`. */
export function dispatchNsVueEvent(
  el: NsVueElement,
  eventName: string,
  ...args: unknown[]
): boolean {
  const primary = el.listeners[eventName];
  const fallback =
    eventName === 'tap'
      ? el.listeners['click']
      : eventName === 'click'
        ? el.listeners['tap']
        : eventName === 'textChange'
          ? el.listeners['input']
          : eventName === 'input'
            ? el.listeners['textChange']
            : undefined;
  if (!primary && !fallback) return false;
  primary?.(...args);
  fallback?.(...args);
  return true;
}

function hasExplicitPosition(props: Record<string, unknown>): boolean {
  if (props['position'] !== undefined) return true;
  const style = props['style'];
  if (style && typeof style === 'object' && !Array.isArray(style)) {
    return (style as Record<string, unknown>)['position'] !== undefined;
  }
  return false;
}

function forwardHeadlessGridTemplate(kernel: Kernel, nodeId: NodeId, template: string): void {
  if (kernel.backend instanceof JsKernelBackend) {
    const layout = kernel.backend.getLayoutEngine() as
      | { setGridTemplateColumns?: (id: NodeId, tpl: string) => void }
      | null;
    layout?.setGridTemplateColumns?.(nodeId, template);
  }
}

function resetSingleStyleProp(kernel: Kernel, el: NsVueElement, key: string): void {
  if (el.id === NODE_ID_NULL || el.destroyed) return;
  switch (key) {
    case 'width':
      setStyleF32(kernel, el.id, StyleProp.WIDTH, 0, StyleUnit.AUTO);
      break;
    case 'height':
      setStyleF32(kernel, el.id, StyleProp.HEIGHT, 0, StyleUnit.AUTO);
      break;
    case 'minWidth':
      setStyleF32(kernel, el.id, StyleProp.MIN_WIDTH, 0, StyleUnit.AUTO);
      break;
    case 'minHeight':
      setStyleF32(kernel, el.id, StyleProp.MIN_HEIGHT, 0, StyleUnit.AUTO);
      break;
    case 'maxWidth':
      setStyleF32(kernel, el.id, StyleProp.MAX_WIDTH, 0, StyleUnit.AUTO);
      break;
    case 'maxHeight':
      setStyleF32(kernel, el.id, StyleProp.MAX_HEIGHT, 0, StyleUnit.AUTO);
      break;
    case 'flexGrow':
      setStyleF32(kernel, el.id, StyleProp.FLEX_GROW, 0);
      break;
    case 'flexShrink':
      setStyleF32(kernel, el.id, StyleProp.FLEX_SHRINK, 1);
      break;
    case 'flexBasis':
      setStyleF32(kernel, el.id, StyleProp.FLEX_BASIS, 0, StyleUnit.AUTO);
      break;
    case 'opacity':
      setHostOpacity(kernel, el.id, 1);
      break;
    case 'backgroundColor':
    case 'background':
      setHostBgColor(kernel, el.id, 0);
      break;
    case 'visibility':
      setHostVisibility(kernel, el.id, HostVisibility.VISIBLE);
      break;
    case 'display':
      setStyleI32(kernel, el.id, StyleProp.DISPLAY, DisplayMode.FLEX);
      break;
    case 'borderWidth':
      setWidgetProp(kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_WIDTH, f32ToU32(0));
      break;
    case 'borderRadius':
    case 'cornerRadius':
      setWidgetProp(kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_RADIUS, f32ToU32(0));
      break;
  }
}

function collectStyleEntries(value: unknown, out: Map<string, unknown>): void {
  if (!value) return;
  if (typeof value === 'string') {
    for (const decl of value.split(';')) {
      const colon = decl.indexOf(':');
      if (colon === -1) continue;
      const prop = decl.slice(0, colon).trim();
      const propVal = decl.slice(colon + 1).trim();
      if (prop && propVal) {
        out.set(normalizeStyleKey(prop), propVal);
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectStyleEntries(item, out);
    }
    return;
  }
  if (typeof value === 'object') {
    for (const [sk, sv] of Object.entries(value as Record<string, unknown>)) {
      if (sv !== undefined && sv !== null) {
        out.set(normalizeStyleKey(sk), sv);
      }
    }
  }
}

function applyVueProp(
  kernel: Kernel,
  el: NsVueElement,
  key: string,
  value: unknown,
  syncClickable: (node: NsVueElement) => void,
  prevValue?: unknown,
): void {
  if (el.id === NODE_ID_NULL || el.destroyed) return;
  if (key === 'backend') return;

  if (key === 'style') {
    const nextMap = new Map<string, unknown>();
    collectStyleEntries(value, nextMap);
    let prevMap: Map<string, unknown> | null = null;
    if (prevValue) {
      prevMap = new Map<string, unknown>();
      collectStyleEntries(prevValue, prevMap);
      for (const prevKey of prevMap.keys()) {
        if (!nextMap.has(prevKey)) {
          resetSingleStyleProp(kernel, el, prevKey);
        }
      }
    }
    for (const [sk, sv] of nextMap) {
      if (!prevMap || !Object.is(prevMap.get(sk), sv)) {
        applyVueProp(kernel, el, sk, sv, syncClickable);
      }
    }
    return;
  }

  if (isEventPropKey(key) || key === 'tap') {
    const eventName = key === 'tap' ? 'tap' : toEventName(key);
    if (typeof value === 'function') {
      el.listeners[eventName] = value as NsVueEventListener;
    } else if (Array.isArray(value)) {
      const fns = value.filter((fn): fn is NsVueEventListener => typeof fn === 'function');
      if (fns.length > 0) {
        el.listeners[eventName] = (...args: unknown[]) => {
          for (const fn of fns) fn(...args);
        };
      } else {
        delete el.listeners[eventName];
      }
    } else {
      delete el.listeners[eventName];
    }
    if (eventName === 'tap' || eventName === 'click') {
      syncClickable(el);
    }
    return;
  }

  if (value === undefined || value === null) {
    return;
  }

  const norm = normalizeStyleKey(key);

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
        setStyleF32(kernel, el.id, prop, d.value, d.unit);
      }
      return;
    }
    case 'flex': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleF32(kernel, el.id, StyleProp.FLEX_GROW, n);
      return;
    }
    case 'flexGrow': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleF32(kernel, el.id, StyleProp.FLEX_GROW, n);
      return;
    }
    case 'flexShrink': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleF32(kernel, el.id, StyleProp.FLEX_SHRINK, n);
      return;
    }
    case 'gap': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleF32(kernel, el.id, StyleProp.GAP, n);
      return;
    }
    case 'rowGap': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleF32(kernel, el.id, StyleProp.ROW_GAP, n);
      return;
    }
    case 'columnGap': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleF32(kernel, el.id, StyleProp.COLUMN_GAP, n);
      return;
    }
    case 'display': {
      const m = typeof value === 'number' ? value : DISPLAY[String(value).trim().toLowerCase()];
      if (m !== undefined) setStyleI32(kernel, el.id, StyleProp.DISPLAY, m);
      return;
    }
    case 'flexDirection': {
      const m = typeof value === 'number' ? value : FLEX_DIR[String(value).trim().toLowerCase()];
      if (m !== undefined) setStyleI32(kernel, el.id, StyleProp.FLEX_DIRECTION, m);
      return;
    }
    case 'orientation': {
      applyLegacyOrientation(kernel, el.id, el.opcode, value);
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
        setStyleEdgesF32(kernel, el.id, StyleProp.INSET, n, edge);
      }
      return;
    }
    case 'dock': {
      const d = String(value).trim().toLowerCase();
      if (d === 'left') setStyleI32(kernel, el.id, StyleProp.ALIGN_SELF, AlignSelf.FLEX_START);
      else if (d === 'right') setStyleI32(kernel, el.id, StyleProp.ALIGN_SELF, AlignSelf.FLEX_END);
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
      if (self !== undefined) setStyleI32(kernel, el.id, StyleProp.ALIGN_SELF, self);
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
      if (self !== undefined) setStyleI32(kernel, el.id, StyleProp.ALIGN_SELF, self);
      return;
    }
    case 'columns': {
      const str = convertLegacyGridTracks(value);
      if (str) {
        forwardHeadlessGridTemplate(kernel, el.id, str);
        setWidgetStringProp(
          kernel,
          el.id,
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
          el.id,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS,
          str,
        );
      }
      return;
    }
    case 'row':
    case 'rowSpan': {
      const rowVal = el.props['row'];
      const spanVal = el.props['rowSpan'] ?? el.props['row-span'];
      const placement = formatLegacyGridPlacement(rowVal, spanVal);
      if (placement) {
        setWidgetStringProp(
          kernel,
          el.id,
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
      const colVal = el.props['col'] ?? el.props['column'];
      const spanVal =
        el.props['colSpan'] ??
        el.props['col-span'] ??
        el.props['columnSpan'] ??
        el.props['column-span'];
      const placement = formatLegacyGridPlacement(colVal, spanVal);
      if (placement) {
        setWidgetStringProp(
          kernel,
          el.id,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.GRID_COLUMN,
          placement,
        );
      }
      return;
    }
    case 'flexWrap': {
      const m = typeof value === 'number' ? value : FLEX_WRAP[String(value).trim().toLowerCase()];
      if (m !== undefined) setStyleI32(kernel, el.id, StyleProp.FLEX_WRAP, m);
      return;
    }
    case 'justifyContent': {
      const m = typeof value === 'number' ? value : JUSTIFY[String(value).trim().toLowerCase()];
      if (m !== undefined) setStyleI32(kernel, el.id, StyleProp.JUSTIFY_CONTENT, m);
      return;
    }
    case 'alignItems': {
      const m = typeof value === 'number' ? value : ALIGN[String(value).trim().toLowerCase()];
      if (m !== undefined) setStyleI32(kernel, el.id, StyleProp.ALIGN_ITEMS, m);
      return;
    }
    case 'alignSelf': {
      const m = typeof value === 'number' ? value : ALIGN_SELF[String(value).trim().toLowerCase()];
      if (m !== undefined) setStyleI32(kernel, el.id, StyleProp.ALIGN_SELF, m);
      return;
    }
    case 'position': {
      const m =
        typeof value === 'number'
          ? value
          : String(value).trim().toLowerCase() === 'absolute'
            ? PositionType.ABSOLUTE
            : PositionType.RELATIVE;
      setStyleI32(kernel, el.id, StyleProp.POSITION_TYPE, m);
      return;
    }
    case 'gridTemplateColumns': {
      const str = String(value).trim();
      if (str) {
        forwardHeadlessGridTemplate(kernel, el.id, str);
        setWidgetStringProp(
          kernel,
          el.id,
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
          el.id,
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
          el.id,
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
          el.id,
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
          el.id,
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
          el.id,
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
          el.id,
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
          el.id,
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
        setWidgetStringProp(
          kernel,
          el.id,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.OVERFLOW_X,
          str,
        );
        setWidgetStringProp(
          kernel,
          el.id,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.OVERFLOW_Y,
          str,
        );
        if (str === 'hidden' || str === 'clip') setHostClip(kernel, el.id, true);
      }
      return;
    }
    case 'overflowX': {
      const str = String(value).trim().toLowerCase();
      if (str) {
        setWidgetStringProp(
          kernel,
          el.id,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.OVERFLOW_X,
          str,
        );
      }
      return;
    }
    case 'overflowY': {
      const str = String(value).trim().toLowerCase();
      if (str) {
        setWidgetStringProp(
          kernel,
          el.id,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.OVERFLOW_Y,
          str,
        );
      }
      return;
    }
    case 'padding': {
      const edges = parseEdgeShorthand(value);
      if (edges) {
        for (const e of edges) {
          setStyleEdgesF32(kernel, el.id, StyleProp.PADDING, e.amount, e.edge);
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
        setStyleEdgesF32(kernel, el.id, StyleProp.PADDING, n, edge);
      }
      return;
    }
    case 'margin': {
      const edges = parseEdgeShorthand(value);
      if (edges) {
        for (const e of edges) {
          setStyleEdgesF32(kernel, el.id, StyleProp.MARGIN, e.amount, e.edge);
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
        setStyleEdgesF32(kernel, el.id, StyleProp.MARGIN, n, edge);
      }
      return;
    }
    case 'backgroundColor':
    case 'background': {
      const rgba = parseRgba(value);
      if (rgba !== null) {
        setHostBgColor(kernel, el.id, rgba);
      } else if (typeof value === 'string' && value.trim().length > 0) {
        setWidgetStringProp(
          kernel,
          el.id,
          WidgetOpcode.VIEW,
          MASON_VIEW_STYLE_PROPS.BACKGROUND,
          value.trim(),
        );
      }
      return;
    }
    case 'opacity': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setHostOpacity(kernel, el.id, n);
      return;
    }
    case 'visibility': {
      const vis =
        typeof value === 'number'
          ? (value as HostVisibility)
          : VISIBILITY[String(value).trim().toLowerCase()];
      if (vis !== undefined) setHostVisibility(kernel, el.id, vis);
      return;
    }
    case 'clip':
      setHostClip(kernel, el.id, Boolean(value));
      return;
    case 'text':
    case 'textContent': {
      el.text = String(value);
      if (el.opcode === WidgetOpcode.INPUT) {
        setWidgetStringProp(kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.TEXT, el.text);
      } else {
        const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        setWidgetStringProp(kernel, el.id, textOp, 1, el.text);
      }
      return;
    }
    case 'value': {
      if (el.opcode === WidgetOpcode.INPUT) {
        el.text = String(value);
        setWidgetStringProp(kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.TEXT, el.text);
      } else if (el.opcode === WidgetOpcode.SLIDER) {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) {
          setWidgetProp(kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.VALUE, f32ToU32(n));
        }
      }
      return;
    }
    case 'hint':
    case 'placeholder': {
      setWidgetStringProp(
        kernel,
        el.id,
        WidgetOpcode.INPUT,
        INPUT_WIDGET_PROPS.HINT,
        String(value),
      );
      return;
    }
    case 'keyboardType': {
      const k =
        typeof value === 'number'
          ? value
          : (KEYBOARD_TYPE_MAP[String(value).trim().toLowerCase()] ?? 0);
      setWidgetProp(
        kernel,
        el.id,
        WidgetOpcode.INPUT,
        INPUT_WIDGET_PROPS.KEYBOARD_TYPE,
        (k | 0) >>> 0,
      );
      return;
    }
    case 'secure': {
      setWidgetProp(
        kernel,
        el.id,
        WidgetOpcode.INPUT,
        INPUT_WIDGET_PROPS.SECURE,
        parseBoolAttr(value) ? 1 : 0,
      );
      return;
    }
    case 'editable': {
      setWidgetProp(
        kernel,
        el.id,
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
          el.id,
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
        el.id,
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
        setWidgetProp(kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.HINT_COLOR, rgba);
      }
      return;
    }
    case 'checked': {
      setWidgetProp(
        kernel,
        el.id,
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
        setWidgetProp(kernel, el.id, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.OFF_COLOR, rgba);
      }
      return;
    }
    case 'minValue':
    case 'min': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        setWidgetProp(kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.MIN_VALUE, f32ToU32(n));
      }
      return;
    }
    case 'maxValue':
    case 'max': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        setWidgetProp(kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.MAX_VALUE, f32ToU32(n));
      }
      return;
    }
    case 'step': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        setWidgetProp(kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.STEP, f32ToU32(n));
      }
      return;
    }
    case 'enabled':
    case 'isEnabled': {
      const flag = parseBoolAttr(value) ? 1 : 0;
      if (el.opcode === WidgetOpcode.SWITCH) {
        setWidgetProp(kernel, el.id, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.ENABLED, flag);
      } else if (el.opcode === WidgetOpcode.SLIDER) {
        setWidgetProp(kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.ENABLED, flag);
      } else if (el.opcode === WidgetOpcode.INPUT) {
        setWidgetProp(kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.EDITABLE, flag);
      }
      return;
    }
    case 'fontSize': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        if (el.opcode === WidgetOpcode.INPUT) {
          setWidgetProp(kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.FONT_SIZE, f32ToU32(n));
        } else {
          const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
          setWidgetProp(kernel, el.id, textOp, 2, f32ToU32(n));
        }
      }
      return;
    }
    case 'color': {
      const rgba = parseRgba(value);
      if (rgba !== null) {
        if (el.opcode === WidgetOpcode.INPUT) {
          setWidgetProp(kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.COLOR, rgba);
        } else if (el.opcode === WidgetOpcode.SWITCH) {
          setWidgetProp(kernel, el.id, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.COLOR, rgba);
        } else if (el.opcode === WidgetOpcode.SLIDER) {
          setWidgetProp(kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.COLOR, rgba);
        } else {
          const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
          setWidgetProp(kernel, el.id, textOp, 3, rgba);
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
        const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        setWidgetProp(kernel, el.id, textOp, 4, (align | 0) >>> 0);
      }
      return;
    }
    case 'textWrap': {
      const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
      setWidgetProp(kernel, el.id, textOp, 5, parseBoolAttr(value) ? 0 : 1);
      return;
    }
    case 'maxLines': {
      const n = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
      if (Number.isFinite(n)) {
        const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        setWidgetProp(kernel, el.id, textOp, 5, (n | 0) >>> 0);
      }
      return;
    }
    case 'bold': {
      const isBold =
        value === true ||
        value === 1 ||
        value === '' ||
        String(value).trim().toLowerCase() === 'true' ||
        String(value).trim() === '1';
      const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
      setWidgetProp(kernel, el.id, textOp, 6, isBold ? 1 : 0);
      return;
    }
    case 'fontWeight': {
      const s = String(value).trim().toLowerCase();
      const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
      const parsed = Number.parseInt(s, 10);
      if (Number.isFinite(parsed) && parsed >= 100 && parsed <= 900) {
        setWidgetProp(kernel, el.id, textOp, 6, parsed >>> 0);
      } else {
        const isBold = s === 'bold' || s === 'semibold';
        setWidgetProp(kernel, el.id, textOp, 6, isBold ? 1 : 0);
      }
      return;
    }
    case 'src':
      setWidgetStringProp(kernel, el.id, WidgetOpcode.IMAGE, 1, String(value));
      return;
    case 'stretch':
    case 'objectFit': {
      const raw = String(value).trim();
      const mode =
        typeof value === 'number'
          ? value
          : (IMAGE_STRETCH[raw] ?? IMAGE_STRETCH[raw.toLowerCase()]);
      if (mode !== undefined) {
        setWidgetProp(kernel, el.id, WidgetOpcode.IMAGE, 2, (mode | 0) >>> 0);
      }
      return;
    }
    case 'tintColor': {
      const rgba = parseRgba(value);
      if (rgba !== null) setWidgetProp(kernel, el.id, WidgetOpcode.IMAGE, 3, rgba);
      return;
    }
    case 'cornerRadius':
    case 'borderRadius': {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) {
        setWidgetProp(
          kernel,
          el.id,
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
          el.id,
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
        setWidgetProp(kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_COLOR, rgba);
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
              el.id,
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
              el.id,
              WidgetOpcode.VIEW,
              MASON_VIEW_STYLE_PROPS.BORDER_WIDTH,
              f32ToU32(width),
            );
          }
        }
      }
      return;
    }
    // Lazy native accessibility host opcodes (0x64 / 0x65) — zero ops on plain nodes!
    case 'accessible':
    case 'accessibilityEnabled': {
      setHostA11yI32(kernel, el.id, A11yProp.ENABLED, parseBoolAttr(value) ? 1 : 0);
      return;
    }
    case 'accessibilityHidden':
    case 'ariaHidden': {
      setHostA11yI32(kernel, el.id, A11yProp.HIDDEN, parseBoolAttr(value) ? 1 : 0);
      return;
    }
    case 'accessibilityRole':
    case 'role': {
      const role =
        typeof value === 'number'
          ? value
          : (A11Y_ROLE_MAP[String(value).trim().toLowerCase()] ?? A11yRole.NONE);
      setHostA11yI32(kernel, el.id, A11yProp.ROLE, role);
      return;
    }
    case 'accessibilityState': {
      const state =
        typeof value === 'number'
          ? value
          : (A11Y_STATE_MAP[String(value).trim().toLowerCase()] ?? A11yState.NORMAL);
      setHostA11yI32(kernel, el.id, A11yProp.STATE, state);
      return;
    }
    case 'accessibilityLiveRegion':
    case 'ariaLive': {
      const live =
        typeof value === 'number'
          ? value
          : (A11Y_LIVE_MAP[String(value).trim().toLowerCase()] ?? A11yLiveRegion.NONE);
      setHostA11yI32(kernel, el.id, A11yProp.LIVE_REGION, live);
      return;
    }
    case 'accessibilityHeading': {
      setHostA11yI32(kernel, el.id, A11yProp.HEADING, parseBoolAttr(value) ? 1 : 0);
      return;
    }
    case 'accessibilityLabel':
    case 'ariaLabel': {
      setHostA11yStr(kernel, el.id, A11yProp.LABEL, String(value));
      return;
    }
    case 'accessibilityHint': {
      setHostA11yStr(kernel, el.id, A11yProp.HINT, String(value));
      return;
    }
    case 'accessibilityValue': {
      setHostA11yStr(kernel, el.id, A11yProp.VALUE, String(value));
      return;
    }
    case 'accessibilityIdentifier':
    case 'testId':
    case 'testID': {
      setHostA11yStr(kernel, el.id, A11yProp.IDENTIFIER, String(value));
      return;
    }
  }
}

export interface NsVueRendererOptions extends RendererOptions<NsVueNode, NsVueElement> {
  createElement(
    type: string,
    namespace?: 'svg' | 'mathml' | undefined,
    isCustomizedBuiltIn?: string,
    vnodeProps?: Record<string, unknown> | null,
  ): NsVueElement;
  createText(text: string): NsVueNode;
  createTextNode(text: string): NsVueNode;
  createComment(text: string): NsVueNode;
  setText(node: NsVueNode, text: string): void;
  setElementText(el: NsVueElement, text: string): void;
  insert(child: NsVueNode, parent: NsVueElement, anchor?: NsVueNode | null): void;
  insertNode(parent: NsVueElement, child: NsVueNode, anchor?: NsVueNode | null): void;
  remove(child: NsVueNode): void;
  removeNode(parent: NsVueElement, child: NsVueNode): void;
  parentNode(node: NsVueNode): NsVueElement | null;
  nextSibling(node: NsVueNode): NsVueNode | null;
  patchProp(el: NsVueElement, key: string, prevValue: unknown, nextValue: unknown): void;
  setProp(el: NsVueElement, key: string, value: unknown): void;
  mount(root: NsVueElement, viewport?: NsVueViewport): number;
  flush(): number;
  getNodeById(nodeId: NodeId): NsVueNode | undefined;
  getActiveNodeCount(): number;
  flushClickableChanges(): void;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
}

/**
 * Creates Vue 3 Custom Renderer `nodeOps` + `patchProp` (`createRenderer(options)`)
 * emitting directly into `@ns-experiment/kernel` SAB commands with zero browser DOM dependencies.
 */
export function createNsVueRendererOptions(
  kernel: Kernel,
  config: NsVueRendererConfig = {},
): NsVueRendererOptions {
  if (config.backend !== undefined) {
    setDefaultLayoutBackend(config.backend);
  }
  const tagMap: Record<string, number> = {
    ...TAG_OPCODES,
    ...(config.customTags ?? {}),
  };
  const notifyMutate = config.onMutate;
  const onNodeClickableChange = config.onNodeClickableChange;

  const nodesById = new Map<NodeId, NsVueNode>();
  const activeClickable = new Set<NodeId>();
  const pendingClickable = new Map<NodeId, boolean>();
  const absoluteLayoutNodes = new WeakSet<NsVueElement>();

  const syncClickableState = (node: NsVueElement): void => {
    if (node.id === NODE_ID_NULL || node.destroyed) return;
    const isClickable = Boolean(node.listeners['tap'] || node.listeners['click']);
    const wasClickable = activeClickable.has(node.id);
    if (isClickable !== wasClickable) {
      if (isClickable) {
        activeClickable.add(node.id);
      } else {
        activeClickable.delete(node.id);
      }
      pendingClickable.set(node.id, isClickable);
    }
  };

  const flushClickableChanges = (): void => {
    if (pendingClickable.size === 0) return;
    const entries = [...pendingClickable.entries()];
    pendingClickable.clear();
    if (!onNodeClickableChange) return;
    for (const [nodeId, clickable] of entries) {
      if (nodesById.has(nodeId)) {
        onNodeClickableChange(nodeId, clickable);
      }
    }
  };

  const materializeTextNode = (node: NsVueNode): void => {
    if (node.id !== NODE_ID_NULL || node.destroyed) return;
    const id = createNode(kernel, WidgetOpcode.TEXT);
    node.id = id;
    nodesById.set(id, node);
    setWidgetStringProp(kernel, id, WidgetOpcode.TEXT, 1, node.text);
  };

  const syncTextElementContent = (textParent: NsVueElement): void => {
    if (textParent.id === NODE_ID_NULL || textParent.destroyed) return;
    let combined = '';
    for (const child of textParent.children) {
      if (child.kind === 'text') {
        combined += child.text;
      }
    }
    textParent.text = combined;
    setWidgetStringProp(kernel, textParent.id, textParent.opcode, 1, combined);
    notifyMutate?.();
  };

  const findNextRealAnchorId = (parent: NsVueElement, anchorIdx: number): NodeId => {
    for (let i = anchorIdx; i < parent.children.length; i++) {
      const candidate = parent.children[i];
      if (candidate && candidate.id !== NODE_ID_NULL) {
        return candidate.id;
      }
    }
    return NODE_ID_NULL;
  };

  const insert = (child: NsVueNode, parent: NsVueElement, anchor?: NsVueNode | null): void => {
    if (child.parent) {
      const prevParent = child.parent;
      const oldIdx = prevParent.children.indexOf(child);
      if (oldIdx !== -1) prevParent.children.splice(oldIdx, 1);
      if (child.kind === 'text' && isTextAggregatingOpcode(prevParent.opcode)) {
        syncTextElementContent(prevParent);
      }
    }
    child.parent = parent;
    const anchorIdx = anchor ? parent.children.indexOf(anchor) : -1;
    if (anchorIdx !== -1) {
      parent.children.splice(anchorIdx, 0, child);
    } else {
      parent.children.push(child);
    }

    if (child.kind === 'text') {
      if (isTextAggregatingOpcode(parent.opcode)) {
        syncTextElementContent(parent);
        return;
      }
      if (child.id === NODE_ID_NULL && child.text.trim().length === 0) {
        return;
      }
      materializeTextNode(child);
    }

    if (parent.id !== NODE_ID_NULL && child.id !== NODE_ID_NULL) {
      if (
        absoluteLayoutNodes.has(parent) &&
        (child.kind !== 'element' || !hasExplicitPosition((child as NsVueElement).props))
      ) {
        setStyleI32(kernel, child.id, StyleProp.POSITION_TYPE, PositionType.ABSOLUTE);
      }
      if (anchorIdx !== -1) {
        const realAnchorId = findNextRealAnchorId(parent, anchorIdx + 1);
        if (realAnchorId !== NODE_ID_NULL) {
          insertBefore(kernel, parent.id, child.id, realAnchorId);
        } else {
          appendChild(kernel, parent.id, child.id);
        }
      } else {
        appendChild(kernel, parent.id, child.id);
      }
      notifyMutate?.();
    }
  };

  const destroySubtree = (node: NsVueNode): void => {
    if (node.destroyed) return;
    if (node.kind === 'element') {
      const el = node as NsVueElement;
      if (el.children.length > 0) {
        const copy = [...el.children];
        for (const c of copy) {
          destroySubtree(c);
        }
        el.children.length = 0;
      }
      for (const k of Object.keys(el.listeners)) {
        delete el.listeners[k];
      }
    }
    node.destroyed = true;
    node.parent = null;
    if (node.id !== NODE_ID_NULL) {
      nodesById.delete(node.id);
      activeClickable.delete(node.id);
      pendingClickable.delete(node.id);
      destroyNode(kernel, node.id);
    }
  };

  const remove = (child: NsVueNode): void => {
    const parent = child.parent;
    if (parent) {
      const idx = parent.children.indexOf(child);
      if (idx !== -1) parent.children.splice(idx, 1);
      child.parent = null;
      if (parent.id !== NODE_ID_NULL && child.id !== NODE_ID_NULL) {
        removeChild(kernel, parent.id, child.id);
      } else if (child.kind === 'text' && isTextAggregatingOpcode(parent.opcode)) {
        syncTextElementContent(parent);
      }
    }
    if (!child.destroyed) {
      destroySubtree(child);
      notifyMutate?.();
    }
  };

  const patchProp = (
    el: NsVueElement,
    key: string,
    prevValue: unknown,
    nextValue: unknown,
  ): void => {
    // Vue 3's mountElement passes vnodeProps to createElement AND calls patchProp(..., null, val).
    // Skip duplicate emission when the exact same prop value was already applied during createElement.
    if (
      prevValue === null &&
      Object.prototype.hasOwnProperty.call(el.props, key) &&
      el.props[key] === nextValue
    ) {
      return;
    }
    el.props[key] = nextValue;
    applyVueProp(kernel, el, key, nextValue, syncClickableState, prevValue);
    notifyMutate?.();
  };

  const createText = (text: string): NsVueNode => {
    return {
      id: NODE_ID_NULL,
      opcode: WidgetOpcode.TEXT,
      tag: '#text',
      kind: 'text',
      parent: null,
      text,
      destroyed: false,
    };
  };

  const flushNow = (): number => {
    const drained = flush(kernel);
    flushClickableChanges();
    return drained;
  };

  return {
    createElement(type, _namespace, _isCustomizedBuiltIn, vnodeProps) {
      const opcode = tagMap[type] ?? tagMap[type.toLowerCase()] ?? WidgetOpcode.VIEW;
      const backendSpec = vnodeProps?.['backend'] as LayoutBackendSpec | undefined;
      const backendId = backendSpec !== undefined ? resolveLayoutBackendId(backendSpec) : 0;
      const flags = backendId !== 0 ? encodeCreateNodeFlags(backendId) : 0;
      const id = createNode(kernel, opcode, flags);
      const el: NsVueElement = {
        id,
        opcode,
        tag: type,
        kind: 'element',
        backendId,
        parent: null,
        children: [],
        props: {},
        listeners: {},
        text: '',
        destroyed: false,
      };
      nodesById.set(id, el);
      const legacyKind = applyLegacyContainerDefaults(kernel, id, type);
      if (legacyKind === LegacyLayoutKind.ABSOLUTE) {
        absoluteLayoutNodes.add(el);
      }
      if (vnodeProps) {
        for (const [k, v] of Object.entries(vnodeProps)) {
          if (k === 'backend') {
            el.props['backend'] = v;
            continue;
          }
          patchProp(el, k, null, v);
        }
      }
      notifyMutate?.();
      return el;
    },

    createText,
    createTextNode: createText,

    createComment(text: string): NsVueNode {
      return {
        id: NODE_ID_NULL,
        opcode: 0,
        tag: '#comment',
        kind: 'comment',
        parent: null,
        text,
        destroyed: false,
      };
    },

    setText(node: NsVueNode, text: string): void {
      node.text = text;
      if (node.kind === 'text' && node.parent && isTextAggregatingOpcode(node.parent.opcode)) {
        syncTextElementContent(node.parent);
        return;
      }
      if (node.kind === 'text' && node.id === NODE_ID_NULL && node.parent && text.trim().length > 0) {
        materializeTextNode(node);
        if (node.parent.id !== NODE_ID_NULL && node.id !== NODE_ID_NULL) {
          const idx = node.parent.children.indexOf(node);
          const anchorId = idx !== -1 ? findNextRealAnchorId(node.parent, idx + 1) : NODE_ID_NULL;
          if (anchorId !== NODE_ID_NULL) {
            insertBefore(kernel, node.parent.id, node.id, anchorId);
          } else {
            appendChild(kernel, node.parent.id, node.id);
          }
          notifyMutate?.();
        }
        return;
      }
      if (node.id !== NODE_ID_NULL) {
        setWidgetStringProp(kernel, node.id, WidgetOpcode.TEXT, 1, text);
        notifyMutate?.();
      }
    },

    setElementText(el: NsVueElement, text: string): void {
      el.text = text;
      if (isTextAggregatingOpcode(el.opcode)) {
        setWidgetStringProp(kernel, el.id, el.opcode, 1, text);
        notifyMutate?.();
      }
    },

    insert,
    insertNode(parent, child, anchor) {
      insert(child, parent, anchor);
    },

    remove,
    removeNode(_parent, child) {
      remove(child);
    },

    parentNode(node: NsVueNode): NsVueElement | null {
      return node.parent;
    },

    nextSibling(node: NsVueNode): NsVueNode | null {
      if (!node.parent) return null;
      const idx = node.parent.children.indexOf(node);
      return idx !== -1 ? (node.parent.children[idx + 1] ?? null) : null;
    },

    patchProp,
    setProp(el, key, value) {
      patchProp(el, key, el.props[key], value);
    },

    mount(root: NsVueElement, viewport?: NsVueViewport): number {
      setRoot(kernel, root.id);
      if (viewport) {
        computeLayout(kernel, root.id, viewport.width, viewport.height);
      }
      return flushNow();
    },

    flush: flushNow,

    getNodeById(nodeId: NodeId): NsVueNode | undefined {
      return nodesById.get(nodeId);
    },

    getActiveNodeCount(): number {
      return nodesById.size;
    },

    flushClickableChanges,

    dispatchNodeEvent(
      nodeId: NodeId,
      eventName: string,
      event: unknown = { nodeId, eventName },
    ): boolean {
      const node = nodesById.get(nodeId);
      if (!node || node.destroyed || node.kind !== 'element') return false;
      return dispatchNsVueEvent(node as NsVueElement, eventName, event);
    },
  };
}

/**
 * Creates a real Vue 3 (`@vue/runtime-core`) application backed by `@ns-experiment/kernel`'s
 * zero-copy SAB command ring and MasonKit layout engine, with zero browser DOM dependencies.
 *
 * Automatically computes layout and flushes queued SAB commands on `mount()` and after
 * every reactive Vue update via Vue's post-flush scheduler (`queuePostFlushCb`).
 */
export function createNsVueApp(
  rootComponent: Component,
  kernel: Kernel,
  options: NsVueAppOptions = {},
): NsVueApp {
  let mounted = false;
  let dirty = false;
  let flushScheduled = false;
  let activeViewport: NsVueViewport | undefined = options.viewport;
  const autoFlush = options.autoFlush ?? true;

  let _lastFlushMs = 0;
  let _lastFlushed = 0;
  let _totalFlushed = 0;
  let _flushCount = 0;

  const notifyAfterFlush = (drained: number): void => {
    options.onFlush?.(drained);
    options.onAfterFlush?.(drained);
  };

  const flushNow = (viewportOverride?: NsVueViewport): number => {
    if (viewportOverride) {
      activeViewport = viewportOverride;
    }
    if (mounted && activeViewport) {
      computeLayout(kernel, root.id, activeViewport.width, activeViewport.height);
    }
    const t0 = nowMs();
    const drained = flush(kernel);
    _lastFlushMs = Math.max(0, nowMs() - t0);
    ops.flushClickableChanges();
    _lastFlushed = drained;
    _totalFlushed += drained;
    _flushCount++;
    dirty = false;
    notifyAfterFlush(drained);
    return drained;
  };

  const scheduleAutoFlush = (): void => {
    dirty = true;
    if (!mounted || !autoFlush || flushScheduled) {
      return;
    }
    flushScheduled = true;
    queuePostFlushCb(() => {
      flushScheduled = false;
      if (mounted && dirty) {
        flushNow();
      }
    });
  };

  if (options.backend !== undefined) {
    setDefaultLayoutBackend(options.backend);
  }
  const baseOps =
    options.ops ??
    createNsVueRendererOptions(kernel, {
      customTags: options.customTags,
      onNodeClickableChange: options.onNodeClickableChange,
      onMutate: () => {
        options.onMutate?.();
        scheduleAutoFlush();
      },
    });

  // If a pre-created `ops` was supplied, wrap mutating hooks so reactive updates still trigger autoFlush.
  const ops: NsVueRendererOptions = options.ops
    ? {
        ...baseOps,
        createElement(type, ns, isBuiltIn, vnodeProps) {
          const el = baseOps.createElement(type, ns, isBuiltIn, vnodeProps);
          scheduleAutoFlush();
          return el;
        },
        setText(node, text) {
          baseOps.setText(node, text);
          scheduleAutoFlush();
        },
        setElementText(el, text) {
          baseOps.setElementText(el, text);
          scheduleAutoFlush();
        },
        insert(child, parent, anchor) {
          baseOps.insert(child, parent, anchor);
          scheduleAutoFlush();
        },
        remove(child) {
          baseOps.remove(child);
          scheduleAutoFlush();
        },
        patchProp(el, key, prevValue, nextValue) {
          baseOps.patchProp(el, key, prevValue, nextValue);
          scheduleAutoFlush();
        },
      }
    : baseOps;

  const renderer = createRenderer<NsVueNode, NsVueElement>(ops);
  const root =
    options.rootElement ?? ops.createElement('view', undefined, undefined, options.rootProps ?? null);
  const app = renderer.createApp(rootComponent, options.props);

  return {
    app,
    root,
    renderer,
    ops,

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
      return ops.getActiveNodeCount();
    },

    mount(viewport?: NsVueViewport): number {
      if (viewport) {
        activeViewport = viewport;
      }
      app.mount(root);
      mounted = true;
      dirty = false;
      setRoot(kernel, root.id);
      if (activeViewport) {
        computeLayout(kernel, root.id, activeViewport.width, activeViewport.height);
      }
      const t0 = nowMs();
      const drained = flush(kernel);
      _lastFlushMs = Math.max(0, nowMs() - t0);
      ops.flushClickableChanges();
      _lastFlushed = drained;
      _totalFlushed += drained;
      _flushCount++;
      notifyAfterFlush(drained);
      return drained;
    },

    unmount(): number {
      if (!mounted) {
        return 0;
      }
      mounted = false;
      flushScheduled = false;
      dirty = false;
      app.unmount();
      const t0 = nowMs();
      const drained = flush(kernel);
      _lastFlushMs = Math.max(0, nowMs() - t0);
      ops.flushClickableChanges();
      _lastFlushed = drained;
      _totalFlushed += drained;
      _flushCount++;
      notifyAfterFlush(drained);
      return drained;
    },

    flush(viewport?: NsVueViewport): number {
      return flushNow(viewport);
    },

    dispatchNodeEvent(
      nodeId: NodeId,
      eventName: string,
      event: unknown = { nodeId, eventName },
    ): boolean {
      return ops.dispatchNodeEvent(nodeId, eventName, event);
    },
  };
}

/** Ergonomic alias for `createNsVueApp`. */
export const createNativeScriptApp = createNsVueApp;
