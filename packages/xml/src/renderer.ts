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
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
} from './constants.js';
import {
  LegacyLayoutKind,
  applyLegacyContainerDefaults,
  applyLegacyOrientation,
  convertLegacyGridTracks,
  formatLegacyGridPlacement,
  getLegacyLayoutKind,
} from './legacy.js';
import {
  Observable,
  ObservableArray,
  isObservable,
  isObservableArray,
  type PropertyChangeData,
} from './observable.js';
import { parseXml, type XmlAstNode, type XmlElementNode, type XmlTextNode } from './parser.js';
import {
  evaluateBindingExpression,
  evaluateBindingSpec,
  assignBindingPath,
  isCallLikeExpression,
  parseBindingAttribute,
  type BindingEvalScope,
  type BindingSpec,
  type XmlAncestorScope,
  type XmlConverter,
} from './bindings.js';
import {
  DEFAULT_TAG_OPCODES,
  getCompiledModuleAssets,
  getRegisteredElementOpcode,
  resolveCustomComponentModule,
  type XmlCodeBehindExports,
} from './registry.js';
import {
  compileStylesheet,
  getGlobalStylesheets,
  matchElementStyles,
  parseInlineStyle,
  type CompiledStylesheet,
  type StyledElementLike,
} from './styles.js';

export interface NsXmlEventData {
  readonly eventName: string;
  readonly object: NsXmlElement;
  readonly bindingContext: unknown;
  readonly value: unknown;
  readonly text: unknown;
  readonly target: unknown;
  readonly [key: string]: unknown;
}

export type NsXmlEventListener = (event: NsXmlEventData) => unknown;

export interface NsXmlPageLike {
  readonly element: NsXmlElement;
  readonly moduleName: string | null;
  readonly frame: NsXmlFrameLike;
}

export interface NsXmlFrameLike {
  readonly root: NsXmlElement;
  readonly currentPage: NsXmlPageLike | null;
  navigate(target: unknown): NsXmlPageLike;
  goBack(): boolean;
  canGoBack(): boolean;
}

export interface NsXmlRendererConfig {
  /** Optional default layout backend (`'standard'`, `'mason'`, `'yoga'`, or numeric ID). */
  backend?: LayoutBackendSpec | undefined;
  customTags?: Readonly<Record<string, number>> | undefined;
  onMutate?: (() => void) | undefined;
  onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined;
  onFrameElement?: ((el: NsXmlElement, defaultPage: string | undefined) => void) | undefined;
}

export interface MountXmlOptions {
  readonly bindingContext?: unknown;
  readonly css?: string | undefined;
  readonly stylesheet?: CompiledStylesheet | null | undefined;
  readonly codeBehind?: XmlCodeBehindExports | undefined;
  readonly converters?: Readonly<Record<string, XmlConverter>> | undefined;
  readonly moduleName?: string | undefined;
  readonly isComponentHost?: boolean | undefined;
  readonly parentElement?: NsXmlElement | null | undefined;
  readonly page?: NsXmlPageLike | null | undefined;
  readonly frame?: NsXmlFrameLike | null | undefined;
  readonly onMutate?: (() => void) | undefined;
}

export interface MountedXmlTree {
  readonly root: NsXmlElement;
  update(): void;
  setBindingContext(ctx: unknown): void;
  destroy(): void;
}

interface MountFrameScope {
  readonly element: NsXmlElement | null;
  readonly ownBindingContext: unknown;
  readonly hasOwnBindingContext: boolean;
  readonly $value: unknown;
  readonly $index: number | undefined;
  readonly $parent: unknown;
  readonly $parents: readonly XmlAncestorScope[];
  readonly codeBehind: XmlCodeBehindExports | undefined;
  readonly converters: Readonly<Record<string, XmlConverter>> | undefined;
  readonly moduleName: string | undefined;
  readonly stylesheet: CompiledStylesheet | null;
  readonly onMutate: (() => void) | undefined;
}

interface MountedRegion {
  getFirstNode(): NsXmlElement | null;
  update(): void;
  destroy(): void;
}

/* ============================================================================
 * Lookup Tables & Parsers for SAB Style / Widget / A11y Dispatch
 * ============================================================================ */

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

const DIM_STYLE_PROPS: Readonly<Record<string, StyleProp>> = {
  width: StyleProp.WIDTH,
  height: StyleProp.HEIGHT,
  minWidth: StyleProp.MIN_WIDTH,
  minHeight: StyleProp.MIN_HEIGHT,
  maxWidth: StyleProp.MAX_WIDTH,
  maxHeight: StyleProp.MAX_HEIGHT,
  flexBasis: StyleProp.FLEX_BASIS,
};

const SCALAR_STYLE_PROPS: Readonly<Record<string, StyleProp>> = {
  flex: StyleProp.FLEX_GROW,
  flexGrow: StyleProp.FLEX_GROW,
  flexShrink: StyleProp.FLEX_SHRINK,
  gap: StyleProp.GAP,
  rowGap: StyleProp.ROW_GAP,
  columnGap: StyleProp.COLUMN_GAP,
  aspectRatio: StyleProp.ASPECT_RATIO,
};

const PADDING_SIDE_EDGES: Readonly<Record<string, EdgeMask>> = {
  paddingTop: EdgeMask.TOP,
  paddingRight: EdgeMask.RIGHT,
  paddingBottom: EdgeMask.BOTTOM,
  paddingLeft: EdgeMask.LEFT,
  paddingHorizontal: EdgeMask.HORIZONTAL,
  paddingVertical: EdgeMask.VERTICAL,
};

const MARGIN_SIDE_EDGES: Readonly<Record<string, EdgeMask>> = {
  marginTop: EdgeMask.TOP,
  marginRight: EdgeMask.RIGHT,
  marginBottom: EdgeMask.BOTTOM,
  marginLeft: EdgeMask.LEFT,
  marginHorizontal: EdgeMask.HORIZONTAL,
  marginVertical: EdgeMask.VERTICAL,
};

const INSET_SIDE_EDGES: Readonly<Record<string, EdgeMask>> = {
  top: EdgeMask.TOP,
  right: EdgeMask.RIGHT,
  bottom: EdgeMask.BOTTOM,
  left: EdgeMask.LEFT,
};

const MASON_VIEW_STRING_ATTRS: Readonly<Record<string, number>> = {
  gridTemplateColumns: MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS,
  gridTemplateRows: MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS,
  gridColumn: MASON_VIEW_STYLE_PROPS.GRID_COLUMN,
  gridRow: MASON_VIEW_STYLE_PROPS.GRID_ROW,
  gridAutoFlow: MASON_VIEW_STYLE_PROPS.GRID_AUTO_FLOW,
  gridAutoRows: MASON_VIEW_STYLE_PROPS.GRID_AUTO_ROWS,
  gridAutoColumns: MASON_VIEW_STYLE_PROPS.GRID_AUTO_COLUMNS,
  boxShadow: MASON_VIEW_STYLE_PROPS.BOX_SHADOW,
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

const EVENT_ATTR_NAMES = new Set<string>([
  'tap',
  'click',
  'doubleTap',
  'longPress',
  'pan',
  'pinch',
  'rotation',
  'swipe',
  'touch',
  'textChange',
  'input',
  'returnPress',
  'focusChange',
  'blur',
  'checkedChange',
  'valueChange',
  'loaded',
  'unloaded',
  'navigatingTo',
  'navigatedTo',
  'navigatingFrom',
  'navigatedFrom',
  'selectedIndexChanged',
  'itemTap',
]);

const COMPONENT_SHELL_ATTRS = new Set<string>([
  'id',
  'class',
  'style',
  'row',
  'rowSpan',
  'row-span',
  'col',
  'column',
  'colSpan',
  'col-span',
  'columnSpan',
  'column-span',
  'gridColumn',
  'grid-column',
  'gridRow',
  'grid-row',
  'dock',
  'left',
  'top',
  'right',
  'bottom',
  'horizontalAlignment',
  'horizontal-alignment',
  'verticalAlignment',
  'vertical-alignment',
  'width',
  'height',
  'minWidth',
  'min-width',
  'minHeight',
  'min-height',
  'maxWidth',
  'max-width',
  'maxHeight',
  'max-height',
  'margin',
  'marginTop',
  'margin-top',
  'marginRight',
  'margin-right',
  'marginBottom',
  'margin-bottom',
  'marginLeft',
  'margin-left',
  'marginHorizontal',
  'margin-horizontal',
  'marginVertical',
  'margin-vertical',
  'flex',
  'flexGrow',
  'flex-grow',
  'flexShrink',
  'flex-shrink',
  'flexBasis',
  'flex-basis',
  'alignSelf',
  'align-self',
  'position',
  'visibility',
  'opacity',
  'testId',
  'testID',
  'accessibilityIdentifier',
  'accessible',
  'accessibilityEnabled',
  'accessibilityLabel',
  'aria-label',
  'accessibilityHint',
  'role',
  'accessibilityRole',
]);

const NATIVESCRIPT_SCHEMA_URIS = new Set<string>([
  'http://schemas.nativescript.org/tns.xsd',
  'https://schemas.nativescript.org/tns.xsd',
  'http://www.nativescript.org/tns.xsd',
]);

function normalizeStyleKey(key: string): string {
  return key.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
}

function isTextAggregatingOpcode(opcode: number): boolean {
  return opcode === WidgetOpcode.TEXT || opcode === WidgetOpcode.BUTTON;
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
  const named = NAMED_COLORS[s.toLowerCase()];
  if (named !== undefined) return named;

  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      const r = Number.parseInt(hex[0]! + hex[0]!, 16);
      const g = Number.parseInt(hex[1]! + hex[1]!, 16);
      const b = Number.parseInt(hex[2]! + hex[2]!, 16);
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
      return ((r << 24) | (g << 16) | (b << 8) | 0xff) >>> 0;
    }
    if (hex.length === 6) {
      const n = Number.parseInt(hex, 16);
      return Number.isNaN(n) ? null : ((n << 8) | 0xff) >>> 0;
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
    return ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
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

function parseEdgeShorthand(value: unknown): Array<{ edge: EdgeMask; amount: number }> | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return [{ edge: EdgeMask.ALL, amount: value }];
  }
  if (typeof value !== 'string') return null;
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map((p) => Number.parseFloat(p))
    .filter((n) => Number.isFinite(n));
  if (parts.length === 1) return [{ edge: EdgeMask.ALL, amount: parts[0]! }];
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

function isEventAttribute(attrName: string): boolean {
  if (EVENT_ATTR_NAMES.has(attrName)) return true;
  if (attrName.length > 2 && attrName.startsWith('on')) {
    const c = attrName.charCodeAt(2);
    return c >= 65 && c <= 90;
  }
  return false;
}

function normalizeEventAttrName(attrName: string): string {
  if (attrName.length > 2 && attrName.startsWith('on')) {
    const c = attrName.charCodeAt(2);
    if (c >= 65 && c <= 90) {
      return attrName[2]!.toLowerCase() + attrName.slice(3);
    }
  }
  return attrName;
}

function findElementAttr(el: XmlElementNode, name: string): string | undefined {
  return el.attributes[name];
}

function isPropertyElement(el: XmlElementNode, ownerTag: string): string | null {
  const prefixDot = `${ownerTag}.`;
  if (el.tag.startsWith(prefixDot)) {
    return el.tag.slice(prefixDot.length);
  }
  const dotIdx = el.tag.indexOf('.');
  if (dotIdx > 0 && el.tag.slice(0, dotIdx).toLowerCase() === ownerTag.toLowerCase()) {
    return el.tag.slice(dotIdx + 1);
  }
  return null;
}

function findDirectPropertyElement(owner: XmlElementNode, propName: string): XmlElementNode | null {
  for (const child of owner.children) {
    if (child.kind !== 'element') continue;
    const prop = isPropertyElement(child, owner.tag);
    if (prop && prop.toLowerCase() === propName.toLowerCase()) {
      return child;
    }
  }
  return null;
}

/* ============================================================================
 * NsXmlElement
 * ============================================================================ */

export class NsXmlElement implements StyledElementLike {
  readonly id: NodeId;
  readonly opcode: number;
  readonly tag: string;
  readonly backendId: number;
  elementId: string | null = null;
  parent: NsXmlElement | null = null;
  readonly children: NsXmlElement[] = [];
  readonly classes: Set<string> = new Set();
  readonly attributes: Map<string, string> = new Map();
  readonly inlineStyles: Map<string, unknown> = new Map();
  readonly listeners: Map<string, Set<NsXmlEventListener>> = new Map();
  text = '';
  destroyed = false;

  /** @internal */ readonly explicitStyleAttrs = new Map<string, unknown>();
  /** @internal */ appliedClassStyles = new Map<string, string>();
  /** @internal */ componentStylesheet: CompiledStylesheet | null = null;
  /** @internal */ isComponentHost = false;
  /** @internal */ readonly gridPlacement: {
    row?: unknown;
    rowSpan?: unknown;
    col?: unknown;
    colSpan?: unknown;
  } = {};
  /** @internal */ twoWayHandlers = new Map<string, (ev: NsXmlEventData) => void>();

  readonly #renderer: NsXmlRenderer;
  #hasOwnBindingContext = false;
  #ownBindingContext: unknown = undefined;
  #ownPage: NsXmlPageLike | null = null;
  #ownFrame: NsXmlFrameLike | null = null;
  #bindingContextListeners = new Set<() => void>();

  constructor(renderer: NsXmlRenderer, id: NodeId, opcode: number, tag: string, backendId = 0) {
    this.#renderer = renderer;
    this.id = id;
    this.opcode = opcode;
    this.tag = tag;
    this.backendId = backendId;
  }

  get bindingContext(): unknown {
    if (this.#hasOwnBindingContext) {
      return this.#ownBindingContext;
    }
    return this.parent ? this.parent.bindingContext : undefined;
  }

  set bindingContext(value: unknown) {
    this.#hasOwnBindingContext = true;
    this.#ownBindingContext = value;
    this._notifyBindingContextUpdated();
  }

  get hasOwnBindingContext(): boolean {
    return this.#hasOwnBindingContext;
  }

  get page(): NsXmlPageLike | null {
    return this.#ownPage ?? this.parent?.page ?? null;
  }

  set page(value: NsXmlPageLike | null) {
    this.#ownPage = value;
  }

  get frame(): NsXmlFrameLike | null {
    return this.#ownFrame ?? this.parent?.frame ?? this.page?.frame ?? null;
  }

  set frame(value: NsXmlFrameLike | null) {
    this.#ownFrame = value;
  }

  getViewById(id: string): NsXmlElement | undefined {
    if (!id) return undefined;
    if (this.elementId === id) return this;
    for (const child of this.children) {
      const found = child.getViewById(id);
      if (found) return found;
    }
    return undefined;
  }

  on(eventName: string, handler: NsXmlEventListener): void {
    this.#renderer.addEventListener(this, eventName, handler);
  }

  off(eventName: string, handler?: NsXmlEventListener): void {
    this.#renderer.removeEventListener(this, eventName, handler);
  }

  /** @internal */
  _registerBindingContextObserver(listener: () => void): () => void {
    this.#bindingContextListeners.add(listener);
    return () => {
      this.#bindingContextListeners.delete(listener);
    };
  }

  /** @internal */
  _notifyBindingContextUpdated(): void {
    for (const listener of [...this.#bindingContextListeners]) {
      listener();
    }
    for (const child of [...this.children]) {
      if (!child.#hasOwnBindingContext) {
        child._notifyBindingContextUpdated();
      }
    }
  }
}

/* ============================================================================
 * NsXmlRenderer
 * ============================================================================ */

export class NsXmlRenderer {
  readonly kernel: Kernel;
  private readonly customTagMap: Record<string, number>;
  private readonly onMutate?: (() => void) | undefined;
  private readonly onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined;
  private readonly onFrameElement?: ((el: NsXmlElement, defaultPage: string | undefined) => void) | undefined;

  private readonly nodesById = new Map<NodeId, NsXmlElement>();
  private readonly activeClickable = new Set<NodeId>();
  private readonly pendingClickable = new Map<NodeId, boolean>();
  private readonly absoluteLayoutNodes = new WeakSet<NsXmlElement>();
  private readonly textSegments = new WeakMap<NsXmlElement, string[]>();
  private readonly pendingGridTemplates = new Map<NodeId, string>();

  constructor(kernel: Kernel, config: NsXmlRendererConfig = {}) {
    this.kernel = kernel;
    if (config.backend !== undefined) {
      setDefaultLayoutBackend(config.backend);
    }
    this.customTagMap = { ...(config.customTags ?? {}) };
    this.onMutate = config.onMutate;
    this.onNodeClickableChange = config.onNodeClickableChange;
    this.onFrameElement = config.onFrameElement;
  }

  getNodeById(nodeId: NodeId): NsXmlElement | undefined {
    return this.nodesById.get(nodeId);
  }

  getActiveNodeCount(): number {
    return this.nodesById.size;
  }

  flushClickableChanges(): void {
    if (this.pendingClickable.size === 0) return;
    const entries = [...this.pendingClickable.entries()];
    this.pendingClickable.clear();
    if (!this.onNodeClickableChange) return;
    for (const [nodeId, clickable] of entries) {
      if (this.nodesById.has(nodeId)) {
        this.onNodeClickableChange(nodeId, clickable);
      }
    }
  }

  resolveTagOpcode(tag: string): number {
    const lower = tag.toLowerCase();
    const custom = this.customTagMap[tag] ?? this.customTagMap[lower];
    if (custom !== undefined) return custom;
    const registered = getRegisteredElementOpcode(tag);
    if (registered !== undefined) return registered;
    return DEFAULT_TAG_OPCODES[tag] ?? DEFAULT_TAG_OPCODES[lower] ?? WidgetOpcode.VIEW;
  }

  createElement(
    tag: string,
    componentSheet: CompiledStylesheet | null = null,
    backend?: LayoutBackendSpec,
  ): NsXmlElement {
    const opcode = this.resolveTagOpcode(tag);
    const backendId = backend !== undefined ? resolveLayoutBackendId(backend) : 0;
    const flags = backendId !== 0 ? encodeCreateNodeFlags(backendId) : 0;
    const id = createNode(this.kernel, opcode, flags);
    const el = new NsXmlElement(this, id, opcode, tag, backendId);
    el.componentStylesheet = componentSheet;
    this.nodesById.set(id, el);

    const legacyKind = applyLegacyContainerDefaults(this.kernel, id, tag);
    if (legacyKind === LegacyLayoutKind.ABSOLUTE) {
      this.absoluteLayoutNodes.add(el);
    }

    if (opcode === WidgetOpcode.SCROLL) {
      setWidgetStringProp(this.kernel, id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'hidden');
      setWidgetStringProp(this.kernel, id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'scroll');
      setStyleF32(this.kernel, id, StyleProp.FLEX_SHRINK, 1);
      setStyleF32(this.kernel, id, StyleProp.MIN_HEIGHT, 0, StyleUnit.POINTS);
    }

    if (componentSheet || getGlobalStylesheets().length > 0) {
      this.syncElementStyles(el);
    }
    this.onMutate?.();
    return el;
  }

  insertElement(parent: NsXmlElement, child: NsXmlElement, anchor: NsXmlElement | null = null): void {
    if (child.parent) {
      this.detachChild(child.parent, child);
    }
    child.parent = parent;
    const anchorIdx = anchor ? parent.children.indexOf(anchor) : -1;
    if (anchorIdx !== -1) {
      parent.children.splice(anchorIdx, 0, child);
    } else {
      parent.children.push(child);
    }

    if (
      this.absoluteLayoutNodes.has(parent) &&
      !child.inlineStyles.has('position') &&
      !child.explicitStyleAttrs.has('position')
    ) {
      setStyleI32(this.kernel, child.id, StyleProp.POSITION_TYPE, PositionType.ABSOLUTE);
    }

    if (anchorIdx !== -1 && anchor && anchor.id !== NODE_ID_NULL) {
      insertBefore(this.kernel, parent.id, child.id, anchor.id);
    } else {
      appendChild(this.kernel, parent.id, child.id);
    }

    if (this.hasAnyDescendantRules(child)) {
      this.syncSubtreeStyles(child);
    }
    this.onMutate?.();
  }

  detachChild(parent: NsXmlElement, child: NsXmlElement): void {
    const idx = parent.children.indexOf(child);
    if (idx !== -1) {
      parent.children.splice(idx, 1);
    }
    if (parent.id !== NODE_ID_NULL && child.id !== NODE_ID_NULL && !parent.destroyed && !child.destroyed) {
      removeChild(this.kernel, parent.id, child.id);
    }
    child.parent = null;
    this.onMutate?.();
  }

  destroyElement(el: NsXmlElement): void {
    if (el.destroyed) return;
    if (el.children.length > 0) {
      for (const child of [...el.children]) {
        this.destroyElement(child);
      }
      el.children.length = 0;
    }
    if (el.parent) {
      this.detachChild(el.parent, el);
    }
    el.destroyed = true;
    el.listeners.clear();
    el.twoWayHandlers.clear();
    if (el.id !== NODE_ID_NULL) {
      this.nodesById.delete(el.id);
      this.activeClickable.delete(el.id);
      this.pendingClickable.delete(el.id);
      this.pendingGridTemplates.delete(el.id);
      destroyNode(this.kernel, el.id);
    }
    this.onMutate?.();
  }

  addEventListener(el: NsXmlElement, eventName: string, handler: NsXmlEventListener): void {
    let bucket = el.listeners.get(eventName);
    if (!bucket) {
      bucket = new Set();
      el.listeners.set(eventName, bucket);
    }
    bucket.add(handler);
    if (eventName === 'tap' || eventName === 'click') {
      this.syncClickableState(el);
    }
  }

  removeEventListener(el: NsXmlElement, eventName: string, handler?: NsXmlEventListener): void {
    const bucket = el.listeners.get(eventName);
    if (!bucket) return;
    if (!handler) {
      el.listeners.delete(eventName);
    } else {
      bucket.delete(handler);
      if (bucket.size === 0) {
        el.listeners.delete(eventName);
      }
    }
    if (eventName === 'tap' || eventName === 'click') {
      this.syncClickableState(el);
    }
  }

  dispatchNodeEvent(
    nodeId: NodeId,
    eventName: string,
    event: unknown = { nodeId, eventName },
  ): boolean {
    const el = this.nodesById.get(nodeId);
    if (!el || el.destroyed) return false;

    const base =
      typeof event === 'object' && event !== null ? (event as Record<string, unknown>) : {};
    const payload: NsXmlEventData = {
      ...base,
      eventName,
      object: el,
      bindingContext: el.bindingContext,
      value: 'value' in base ? base['value'] : undefined,
      text: 'text' in base ? base['text'] : undefined,
      target: 'target' in base ? base['target'] : el,
    };

    const twoWayKey = eventName === 'input' ? 'textChange' : eventName;
    const twoWayHandler = el.twoWayHandlers.get(twoWayKey);
    let handled = false;
    if (twoWayHandler) {
      twoWayHandler(payload);
      handled = true;
    }

    const aliasName =
      eventName === 'tap'
        ? 'click'
        : eventName === 'click'
          ? 'tap'
          : eventName === 'textChange'
            ? 'input'
            : eventName === 'input'
              ? 'textChange'
              : null;

    const primary = el.listeners.get(eventName);
    const fallback = aliasName ? el.listeners.get(aliasName) : undefined;
    if (primary && primary.size > 0) {
      handled = true;
      for (const fn of [...primary]) fn(payload);
    }
    if (fallback && fallback.size > 0) {
      handled = true;
      for (const fn of [...fallback]) fn(payload);
    }

    return handled;
  }

  setAttribute(el: NsXmlElement, name: string, value: string): void {
    el.attributes.set(name, value);
    if (name === 'id') {
      el.elementId = value.trim() || null;
      this.syncElementStyles(el);
      if (this.hasAnyDescendantRules(el) && el.children.length > 0) {
        this.syncChildrenStyles(el);
      }
      return;
    }
    if (name === 'class') {
      el.classes.clear();
      for (const tok of value.split(/\s+/)) {
        if (tok) el.classes.add(tok);
      }
      this.syncElementStyles(el);
      if (this.hasAnyDescendantRules(el) && el.children.length > 0) {
        this.syncChildrenStyles(el);
      }
      return;
    }
    if (name === 'style') {
      this.applyInlineStyleString(el, value);
      return;
    }
    const norm = normalizeStyleKey(name);
    el.explicitStyleAttrs.set(norm, value);
    this.applyPropertyOrStyle(el, name, value);
  }

  applyResolvedAttribute(el: NsXmlElement, name: string, value: unknown): void {
    if (name === 'id') {
      const str = value === null || value === undefined ? '' : String(value).trim();
      el.attributes.set(name, str);
      el.elementId = str || null;
      this.syncElementStyles(el);
      if (this.hasAnyDescendantRules(el) && el.children.length > 0) {
        this.syncChildrenStyles(el);
      }
      return;
    }
    if (name === 'class') {
      const str = value === null || value === undefined ? '' : String(value);
      el.attributes.set(name, str);
      el.classes.clear();
      for (const tok of str.split(/\s+/)) {
        if (tok) el.classes.add(tok);
      }
      this.syncElementStyles(el);
      if (this.hasAnyDescendantRules(el) && el.children.length > 0) {
        this.syncChildrenStyles(el);
      }
      return;
    }
    if (name === 'style') {
      if (typeof value === 'string') {
        el.attributes.set(name, value);
        this.applyInlineStyleString(el, value);
      } else if (value && typeof value === 'object') {
        this.applyInlineStyleRecord(el, value as Record<string, unknown>);
      } else {
        this.applyInlineStyleString(el, '');
      }
      return;
    }

    el.attributes.set(name, value === null || value === undefined ? '' : String(value));
    const norm = normalizeStyleKey(name);
    if (value === null || value === undefined) {
      el.explicitStyleAttrs.delete(norm);
      const fallback = el.inlineStyles.get(norm) ?? el.appliedClassStyles.get(norm);
      if (fallback !== undefined) {
        this.applyPropertyOrStyle(el, norm, fallback);
      } else {
        this.resetSingleStyleProp(el, norm);
      }
      return;
    }
    el.explicitStyleAttrs.set(norm, value);
    this.applyPropertyOrStyle(el, name, value);
  }

  mount(root: NsXmlElement, viewport?: { width: number; height: number }): number {
    setRoot(this.kernel, root.id);
    let drained = 0;
    if (this.pendingGridTemplates.size > 0 && this.kernel.backend instanceof JsKernelBackend) {
      drained += flush(this.kernel);
      this.applyPendingHeadlessGridTemplates();
    }
    if (viewport) {
      computeLayout(this.kernel, root.id, viewport.width, viewport.height);
    }
    drained += flush(this.kernel);
    this.flushClickableChanges();
    return drained;
  }

  flush(): number {
    let drained = 0;
    if (this.pendingGridTemplates.size > 0 && this.kernel.backend instanceof JsKernelBackend) {
      drained += flush(this.kernel);
      this.applyPendingHeadlessGridTemplates();
    }
    drained += flush(this.kernel);
    this.flushClickableChanges();
    return drained;
  }

  hasPendingHeadlessGridTemplates(): boolean {
    return this.pendingGridTemplates.size > 0 && this.kernel.backend instanceof JsKernelBackend;
  }

  applyPendingHeadlessGridTemplates(): void {
    if (this.pendingGridTemplates.size === 0) return;
    if (this.kernel.backend instanceof JsKernelBackend) {
      const layout = this.kernel.backend.getLayoutEngine() as
        | { setGridTemplateColumns?: (id: NodeId, tpl: string) => void }
        | null;
      if (layout?.setGridTemplateColumns) {
        for (const [nodeId, tpl] of this.pendingGridTemplates) {
          layout.setGridTemplateColumns(nodeId, tpl);
        }
      }
    }
    this.pendingGridTemplates.clear();
  }

  /* ==========================================================================
   * Reactive XML / AST Mounting
   * ========================================================================== */

  mountXml(xmlSource: string, options: MountXmlOptions = {}): MountedXmlTree {
    const fileName = options.moduleName ? `${options.moduleName}.xml` : '<xml>';
    const ast = parseXml(xmlSource, fileName);
    return this.mountAst(ast, options);
  }

  mountAst(ast: XmlElementNode, options: MountXmlOptions = {}): MountedXmlTree {
    const compiledSheet =
      options.stylesheet ?? (options.css ? compileStylesheet(options.css) : null);

    const parentEl = options.parentElement ?? null;
    const ancestors: XmlAncestorScope[] = [];
    let cursor: NsXmlElement | null = parentEl;
    while (cursor) {
      if (cursor.hasOwnBindingContext || cursor === parentEl) {
        ancestors.push({ tag: cursor.tag, bindingContext: cursor.bindingContext });
      }
      cursor = cursor.parent;
    }

    const scope: MountFrameScope = {
      element: parentEl,
      ownBindingContext: options.bindingContext,
      hasOwnBindingContext: options.bindingContext !== undefined,
      $value: undefined,
      $index: undefined,
      $parent: parentEl?.bindingContext,
      $parents: ancestors,
      codeBehind: options.codeBehind,
      converters: options.converters,
      moduleName: options.moduleName,
      stylesheet: compiledSheet,
      onMutate: options.onMutate ?? this.onMutate,
    };

    const rootRegion = this.createElementRegion(
      ast,
      scope,
      parentEl,
      () => null,
      Boolean(options.isComponentHost),
      options.page ?? null,
      options.frame ?? null,
    );

    const root = rootRegion.getFirstNode();
    if (!root) {
      throw new Error('Root XML element failed to mount');
    }

    return {
      root,
      update: () => rootRegion.update(),
      setBindingContext: (ctx: unknown) => {
        root.bindingContext = ctx;
      },
      destroy: () => rootRegion.destroy(),
    };
  }

  private resolveEvalScope(
    scope: MountFrameScope,
    targetEl: NsXmlElement | null,
    onReadObservable?: (obs: Observable, propName?: string) => void,
    eventArg?: unknown,
  ): BindingEvalScope {
    const bindingContext =
      scope.hasOwnBindingContext
        ? scope.ownBindingContext
        : targetEl
          ? targetEl.bindingContext
          : scope.element?.bindingContext;

    const $parent =
      scope.$parent !== undefined
        ? scope.$parent
        : targetEl?.parent
          ? targetEl.parent.bindingContext
          : scope.element?.bindingContext;

    const parents: XmlAncestorScope[] = [...scope.$parents];
    if (parents.length === 0 && targetEl) {
      let cur = targetEl.parent;
      while (cur) {
        if (cur.hasOwnBindingContext || cur.tag) {
          parents.push({ tag: cur.tag, bindingContext: cur.bindingContext });
        }
        cur = cur.parent;
      }
    }

    return {
      bindingContext,
      $value: scope.$value,
      $index: scope.$index,
      $parent,
      $parents: parents,
      $event: eventArg,
      codeBehind: scope.codeBehind,
      converters: scope.converters,
      onReadObservable,
    };
  }

  private createReactiveTracker(
    onChanged: () => void,
  ): {
    syncSubscriptions: (nextMap: Map<Observable, Set<string> | null>) => void;
    dispose: () => void;
  } {
    const subscribed = new Map<Observable, Set<string> | null>();
    const listener = (data: PropertyChangeData): void => {
      const props = subscribed.get(data.object);
      if (props === undefined) return;
      if (props === null || props.has(data.propertyName)) {
        onChanged();
      }
    };
    const arrayListener = (): void => {
      onChanged();
    };

    const syncSubscriptions = (nextMap: Map<Observable, Set<string> | null>): void => {
      for (const oldObs of [...subscribed.keys()]) {
        if (!nextMap.has(oldObs)) {
          oldObs.off(Observable.propertyChangeEvent, listener);
          if (isObservableArray(oldObs)) {
            oldObs.off(ObservableArray.changeEvent, arrayListener);
          }
          subscribed.delete(oldObs);
        }
      }
      for (const [obs, props] of nextMap) {
        if (!subscribed.has(obs)) {
          obs.on(Observable.propertyChangeEvent, listener);
          if (isObservableArray(obs)) {
            obs.on(ObservableArray.changeEvent, arrayListener);
          }
        }
        subscribed.set(obs, props === null ? null : new Set(props));
      }
    };

    const dispose = (): void => {
      for (const obs of subscribed.keys()) {
        obs.off(Observable.propertyChangeEvent, listener);
        if (isObservableArray(obs)) {
          obs.off(ObservableArray.changeEvent, arrayListener);
        }
      }
      subscribed.clear();
    };

    return {
      syncSubscriptions,
      dispose,
    };
  }

  private evaluateTrackedBinding(
    spec: BindingSpec,
    scope: MountFrameScope,
    targetEl: NsXmlElement | null,
    tracker: { syncSubscriptions: (nextMap: Map<Observable, Set<string> | null>) => void },
  ): unknown {
    const observed = new Map<Observable, Set<string> | null>();
    const onRead = (obs: Observable, propName?: string): void => {
      if (propName === undefined) {
        observed.set(obs, null);
        return;
      }
      const existing = observed.get(obs);
      if (existing === null) return;
      if (existing) {
        existing.add(propName);
      } else {
        observed.set(obs, new Set([propName]));
      }
    };
    const evalScope = this.resolveEvalScope(scope, targetEl, onRead);
    const result = evaluateBindingSpec(spec, evalScope);
    if (isObservable(evalScope.bindingContext) && !observed.has(evalScope.bindingContext)) {
      observed.set(evalScope.bindingContext, null);
    }
    tracker.syncSubscriptions(observed);
    return result;
  }

  private createChildRegion(
    node: XmlAstNode,
    scope: MountFrameScope,
    parentEl: NsXmlElement,
    findAnchor: () => NsXmlElement | null,
  ): MountedRegion | null {
    if (node.kind === 'text') {
      if (isTextAggregatingOpcode(parentEl.opcode)) {
        return null; // handled via aggregate text binding on parentEl
      }
      if (node.value.trim().length === 0) {
        return null;
      }
      return this.createTextElementRegion(node, scope, parentEl, findAnchor);
    }

    // Property elements (<Page.actionBar>, <Repeater.itemTemplate>, etc.) are handled by their owner element
    if (isPropertyElement(node, parentEl.tag)) {
      return null;
    }

    const ifAttr = findElementAttr(node, 'if');
    if (ifAttr !== undefined) {
      return this.createIfRegion(node, ifAttr, scope, parentEl, findAnchor);
    }

    return this.createInnerElementOrComponentRegion(node, scope, parentEl, findAnchor);
  }

  private createInnerElementOrComponentRegion(
    node: XmlElementNode,
    scope: MountFrameScope,
    parentEl: NsXmlElement | null,
    findAnchor: () => NsXmlElement | null,
    isComponentHost = false,
    page: NsXmlPageLike | null = null,
    frame: NsXmlFrameLike | null = null,
  ): MountedRegion {
    if (
      node.prefix !== null &&
      (!node.namespaceUri || !NATIVESCRIPT_SCHEMA_URIS.has(node.namespaceUri))
    ) {
      const resolved = resolveCustomComponentModule(scope.moduleName, node.namespaceUri, node.tag);
      if (resolved) {
        return this.createCustomComponentRegion(
          node,
          resolved.moduleName,
          resolved.entry,
          scope,
          parentEl,
          findAnchor,
        );
      }
    }

    const lower = node.tag.toLowerCase();
    if (lower === 'repeater') {
      return this.createRepeaterRegion(node, scope, parentEl, findAnchor);
    }
    if (lower === 'tabview' || lower === 'tab-view') {
      return this.createTabViewRegion(node, scope, parentEl, findAnchor);
    }

    return this.createElementRegion(
      node,
      scope,
      parentEl,
      findAnchor,
      isComponentHost,
      page,
      frame,
    );
  }

  private createIfRegion(
    node: XmlElementNode,
    ifAttrRaw: string,
    scope: MountFrameScope,
    parentEl: NsXmlElement,
    findAnchor: () => NsXmlElement | null,
  ): MountedRegion {
    const spec = parseBindingAttribute(ifAttrRaw);
    let inner: MountedRegion | null = null;
    let disposed = false;

    const tracker = this.createReactiveTracker(() => {
      if (!disposed) {
        evaluate();
        scope.onMutate?.();
      }
    });

    const evaluate = (): void => {
      if (disposed) return;
      const cond = Boolean(this.evaluateTrackedBinding(spec, scope, parentEl, tracker));

      if (cond && !inner) {
        const strippedAttrs: Record<string, string> = {};
        for (const [k, v] of Object.entries(node.attributes)) {
          if (k !== 'if') strippedAttrs[k] = v;
        }
        const strippedNode: XmlElementNode = { ...node, attributes: strippedAttrs };
        inner = this.createInnerElementOrComponentRegion(
          strippedNode,
          scope,
          parentEl,
          findAnchor,
        );
      } else if (!cond && inner) {
        inner.destroy();
        inner = null;
      } else if (cond && inner) {
        inner.update();
      }
    };

    const unregParentCtx = parentEl._registerBindingContextObserver(() => evaluate());
    evaluate();

    return {
      getFirstNode: () => inner?.getFirstNode() ?? null,
      update: () => evaluate(),
      destroy: () => {
        if (disposed) return;
        disposed = true;
        unregParentCtx();
        tracker.dispose();
        if (inner) {
          inner.destroy();
          inner = null;
        }
      },
    };
  }

  private createTextElementRegion(
    node: XmlTextNode,
    scope: MountFrameScope,
    parentEl: NsXmlElement,
    findAnchor: () => NsXmlElement | null,
  ): MountedRegion {
    const el = this.createElement('text', scope.stylesheet);
    const spec = parseBindingAttribute(node.value);
    let disposed = false;

    const tracker = this.createReactiveTracker(() => {
      if (!disposed) {
        apply();
        scope.onMutate?.();
      }
    });

    const apply = (): void => {
      if (disposed || el.destroyed) return;
      const val = this.evaluateTrackedBinding(spec, scope, el, tracker);
      const str = val === null || val === undefined ? '' : String(val);
      if (el.text !== str) {
        this.applyResolvedAttribute(el, 'text', str);
      }
    };

    this.insertElement(parentEl, el, findAnchor());
    const unregCtx = el._registerBindingContextObserver(() => apply());
    apply();

    return {
      getFirstNode: () => (el.destroyed ? null : el),
      update: () => apply(),
      destroy: () => {
        if (disposed) return;
        disposed = true;
        unregCtx();
        tracker.dispose();
        this.destroyElement(el);
      },
    };
  }

  private createElementRegion(
    node: XmlElementNode,
    scope: MountFrameScope,
    parentEl: NsXmlElement | null,
    findAnchor: () => NsXmlElement | null,
    isComponentHost = false,
    page: NsXmlPageLike | null = null,
    frame: NsXmlFrameLike | null = null,
  ): MountedRegion {
    const rawBackendAttr = findElementAttr(node, 'backend');
    let resolvedBackend: LayoutBackendSpec | undefined;
    if (rawBackendAttr !== undefined) {
      const backendSpec = parseBindingAttribute(rawBackendAttr);
      if (backendSpec.kind === 'literal') {
        resolvedBackend = backendSpec.value as LayoutBackendSpec;
      } else {
        const evalVal = evaluateBindingSpec(backendSpec, this.resolveEvalScope(scope, parentEl));
        if (evalVal !== null && evalVal !== undefined) {
          resolvedBackend = evalVal as LayoutBackendSpec;
        }
      }
    }

    const el = this.createElement(node.tag, scope.stylesheet, resolvedBackend);
    if (rawBackendAttr !== undefined) {
      el.attributes.set('backend', rawBackendAttr);
    }
    el.isComponentHost = isComponentHost;
    if (scope.hasOwnBindingContext) {
      el.bindingContext = scope.ownBindingContext;
    }
    if (page) el.page = page;
    if (frame) el.frame = frame;

    if (parentEl) {
      this.insertElement(parentEl, el, findAnchor());
    }
    if (isComponentHost) {
      this.syncElementStyles(el);
    }

    const disposers: Array<() => void> = [];
    const childRegions: MountedRegion[] = [];
    const updaters: Array<() => void> = [];

    const runUpdates = (): void => {
      for (const u of updaters) u();
      for (const c of childRegions) c.update();
    };

    const unregOwnCtx = el._registerBindingContextObserver(() => {
      for (const u of updaters) u();
    });
    disposers.push(unregOwnCtx);

    const isActionBar = node.tag.toLowerCase() === 'actionbar' || node.tag.toLowerCase() === 'action-bar';
    const hasExplicitLabelOrTitleView =
      isActionBar &&
      node.children.some(
        (c) =>
          c.kind === 'element' &&
          (c.tag.toLowerCase() === 'label' ||
            c.tag.toLowerCase() === 'actionbar.titleview' ||
            c.tag.toLowerCase() === 'action-bar.title-view'),
      );

    let actionBarTitleEl: NsXmlElement | null = null;
    if (isActionBar && findElementAttr(node, 'title') !== undefined && !hasExplicitLabelOrTitleView) {
      actionBarTitleEl = this.createElement('Label', scope.stylesheet);
      this.applyResolvedAttribute(actionBarTitleEl, 'fontSize', 18);
      this.applyResolvedAttribute(actionBarTitleEl, 'fontWeight', 'bold');
      this.applyResolvedAttribute(actionBarTitleEl, 'flexGrow', 1);
    }

    // Bind attributes
    for (const [attrName, rawVal] of Object.entries(node.attributes)) {
      if (attrName === 'if' || attrName === 'backend') continue;

      if (isEventAttribute(attrName)) {
        const eventName = normalizeEventAttrName(attrName);
        const handler = this.createEventHandler(el, rawVal, scope);
        this.addEventListener(el, eventName, handler);
        disposers.push(() => this.removeEventListener(el, eventName, handler));
        continue;
      }

      const spec = parseBindingAttribute(rawVal);

      if (isActionBar && attrName === 'title' && actionBarTitleEl) {
        const bindTitle = this.bindReactiveValue(spec, el, scope, (val) => {
          if (actionBarTitleEl && !actionBarTitleEl.destroyed) {
            this.applyResolvedAttribute(
              actionBarTitleEl,
              'text',
              val === null || val === undefined ? '' : String(val),
            );
          }
        });
        updaters.push(bindTitle.update);
        disposers.push(bindTitle.dispose);
        continue;
      }

      if (spec.kind === 'literal') {
        this.setAttribute(el, attrName, spec.value);
        continue;
      }

      // Two-way write-back registration for form controls
      if (spec.kind === 'expression' && spec.twoWay) {
        if (
          el.opcode === WidgetOpcode.INPUT &&
          (attrName === 'text' || attrName === 'value')
        ) {
          el.twoWayHandlers.set('textChange', (ev) => {
            const nextVal = ev.text !== undefined ? ev.text : ev.value;
            const evalScope = this.resolveEvalScope(scope, el);
            assignBindingPath(evalScope, spec.expression, nextVal ?? '');
          });
        } else if (el.opcode === WidgetOpcode.SWITCH && attrName === 'checked') {
          el.twoWayHandlers.set('checkedChange', (ev) => {
            const evalScope = this.resolveEvalScope(scope, el);
            assignBindingPath(evalScope, spec.expression, Boolean(ev.value));
          });
        } else if (el.opcode === WidgetOpcode.SLIDER && attrName === 'value') {
          el.twoWayHandlers.set('valueChange', (ev) => {
            const num = Number(ev.value);
            if (Number.isFinite(num)) {
              const evalScope = this.resolveEvalScope(scope, el);
              assignBindingPath(evalScope, spec.expression, num);
            }
          });
        }
      }

      let hasLast = false;
      let lastVal: unknown = undefined;
      const binding = this.bindReactiveValue(spec, el, scope, (nextVal) => {
        if (hasLast && Object.is(lastVal, nextVal)) return;
        hasLast = true;
        lastVal = nextVal;
        this.applyResolvedAttribute(el, attrName, nextVal);
      });
      updaters.push(binding.update);
      disposers.push(binding.dispose);
    }

    // Mount `<Page.actionBar>` first if present on Page
    const childScope: MountFrameScope = {
      ...scope,
      element: el,
      hasOwnBindingContext: false,
      ownBindingContext: undefined,
    };

    const actionBarPropEl = findDirectPropertyElement(node, 'actionBar');
    if (actionBarPropEl) {
      for (const abChild of actionBarPropEl.children) {
        if (abChild.kind === 'element') {
          const regionIdx = childRegions.length;
          const reg = this.createChildRegion(abChild, childScope, el, () =>
            this.findNextRegionAnchor(childRegions, regionIdx + 1),
          );
          if (reg) childRegions.push(reg);
        }
      }
    }

    // Mount `<ActionBar.titleView>` children if on ActionBar
    const titleViewPropEl = isActionBar ? findDirectPropertyElement(node, 'titleView') : null;
    if (titleViewPropEl) {
      for (const tvChild of titleViewPropEl.children) {
        if (tvChild.kind === 'element') {
          const regionIdx = childRegions.length;
          const reg = this.createChildRegion(tvChild, childScope, el, () =>
            this.findNextRegionAnchor(childRegions, regionIdx + 1),
          );
          if (reg) childRegions.push(reg);
        }
      }
    }

    // Mount children (or aggregate text nodes for text/button elements)
    if (isTextAggregatingOpcode(el.opcode)) {
      const textChildren = node.children.filter((c): c is XmlTextNode => c.kind === 'text');
      if (textChildren.length > 0 && findElementAttr(node, 'text') === undefined) {
        const segments = new Array<string>(textChildren.length).fill('');
        this.textSegments.set(el, segments);
        textChildren.forEach((tc, idx) => {
          const spec = parseBindingAttribute(tc.value);
          if (spec.kind === 'literal') {
            segments[idx] = spec.value;
            return;
          }
          const binding = this.bindReactiveValue(spec, el, scope, (val) => {
            segments[idx] = val === null || val === undefined ? '' : String(val);
            this.applyResolvedAttribute(el, 'text', segments.join(''));
          });
          updaters.push(binding.update);
          disposers.push(binding.dispose);
        });
        this.applyResolvedAttribute(el, 'text', segments.join(''));
      }
    } else {
      for (const childAst of node.children) {
        const regionIdx = childRegions.length;
        const reg = this.createChildRegion(childAst, childScope, el, () =>
          this.findNextRegionAnchor(childRegions, regionIdx + 1),
        );
        if (reg) childRegions.push(reg);
      }
      if (actionBarTitleEl) {
        this.insertElement(el, actionBarTitleEl, null);
      }
    }

    // Invoke Frame mount hook if this element is a <Frame>
    if (node.tag.toLowerCase() === 'frame') {
      this.onFrameElement?.(el, findElementAttr(node, 'defaultPage'));
    }

    // Fire `loaded` event for non-Page elements or standalone Pages (Frame manages Page lifecycle)
    const isManagedByFrame = frame !== null || page !== null;
    if (node.tag.toLowerCase() !== 'page' || !isManagedByFrame) {
      const loadedAttr = findElementAttr(node, 'loaded');
      if (loadedAttr !== undefined) {
        this.dispatchNodeEvent(el.id, 'loaded');
      }
    }

    return {
      getFirstNode: () => (el.destroyed ? null : el),
      update: runUpdates,
      destroy: () => {
        for (const reg of [...childRegions]) {
          reg.destroy();
        }
        childRegions.length = 0;
        for (const d of disposers) {
          d();
        }
        disposers.length = 0;
        if (actionBarTitleEl && !actionBarTitleEl.destroyed) {
          this.destroyElement(actionBarTitleEl);
        }
        this.destroyElement(el);
      },
    };
  }

  private createRepeaterRegion(
    node: XmlElementNode,
    scope: MountFrameScope,
    parentEl: NsXmlElement | null,
    findAnchor: () => NsXmlElement | null,
  ): MountedRegion {
    const repeaterEl = this.createElement(node.tag, scope.stylesheet);
    if (scope.hasOwnBindingContext) {
      repeaterEl.bindingContext = scope.ownBindingContext;
    }
    if (parentEl) {
      this.insertElement(parentEl, repeaterEl, findAnchor());
    }

    // Apply <Repeater.itemsLayout> defaults & attributes onto repeaterEl
    const itemsLayoutProp = findDirectPropertyElement(node, 'itemsLayout');
    if (itemsLayoutProp) {
      const layoutNode = itemsLayoutProp.children.find(
        (c): c is XmlElementNode => c.kind === 'element',
      );
      if (layoutNode) {
        applyLegacyContainerDefaults(this.kernel, repeaterEl.id, layoutNode.tag);
        for (const [k, v] of Object.entries(layoutNode.attributes)) {
          this.setAttribute(repeaterEl, k, v);
        }
      }
    }

    const disposers: Array<() => void> = [];
    const updaters: Array<() => void> = [];
    disposers.push(
      repeaterEl._registerBindingContextObserver(() => {
        for (const u of updaters) u();
        syncItems();
      }),
    );

    for (const [attrName, rawVal] of Object.entries(node.attributes)) {
      if (attrName === 'items' || attrName === 'if') continue;
      if (isEventAttribute(attrName)) {
        const eventName = normalizeEventAttrName(attrName);
        const handler = this.createEventHandler(repeaterEl, rawVal, scope);
        this.addEventListener(repeaterEl, eventName, handler);
        disposers.push(() => this.removeEventListener(repeaterEl, eventName, handler));
        continue;
      }
      const spec = parseBindingAttribute(rawVal);
      if (spec.kind === 'literal') {
        this.setAttribute(repeaterEl, attrName, spec.value);
      } else {
        const b = this.bindReactiveValue(spec, repeaterEl, scope, (val) => {
          this.applyResolvedAttribute(repeaterEl, attrName, val);
        });
        updaters.push(b.update);
        disposers.push(b.dispose);
      }
    }

    // Resolve item template AST nodes
    const templateProp = findDirectPropertyElement(node, 'itemTemplate');
    const templateNodes: XmlAstNode[] = templateProp
      ? [...templateProp.children]
      : node.children.filter(
          (c) =>
            c.kind !== 'element' ||
            isPropertyElement(c, node.tag) === null,
        );

    const itemsAttr = findElementAttr(node, 'items');
    const itemsSpec = itemsAttr !== undefined ? parseBindingAttribute(itemsAttr) : null;

    let itemRegions: MountedRegion[] = [];
    let currentItemsSource: unknown = undefined;
    let disposed = false;

    const rebuildItems = (itemsVal: unknown): void => {
      if (disposed || repeaterEl.destroyed) return;
      for (const reg of itemRegions) {
        reg.destroy();
      }
      itemRegions = [];

      const count = getItemsLength(itemsVal);
      if (count <= 0) return;

      const parentCtx = repeaterEl.bindingContext;
      const baseParents: XmlAncestorScope[] = [
        { tag: repeaterEl.tag, bindingContext: parentCtx },
        ...scope.$parents,
      ];

      for (let idx = 0; idx < count; idx++) {
        const item = getItemAt(itemsVal, idx);
        const itemScope: MountFrameScope = {
          element: repeaterEl,
          ownBindingContext: item,
          hasOwnBindingContext: true,
          $value: item,
          $index: idx,
          $parent: parentCtx,
          $parents: baseParents,
          codeBehind: scope.codeBehind,
          converters: scope.converters,
          moduleName: scope.moduleName,
          stylesheet: scope.stylesheet,
          onMutate: scope.onMutate,
        };

        for (const tplNode of templateNodes) {
          const regionIdx = itemRegions.length;
          const reg = this.createChildRegion(tplNode, itemScope, repeaterEl, () =>
            this.findNextRegionAnchor(itemRegions, regionIdx + 1),
          );
          if (reg) itemRegions.push(reg);
        }
      }
    };

    const arrayChangeHandler = (): void => {
      if (!disposed) {
        rebuildItems(currentItemsSource);
        scope.onMutate?.();
      }
    };

    const tracker = this.createReactiveTracker(() => {
      if (!disposed) {
        syncItems();
        scope.onMutate?.();
      }
    });

    const syncItems = (): void => {
      if (disposed || repeaterEl.destroyed || !itemsSpec) return;
      const nextItems = this.evaluateTrackedBinding(itemsSpec, scope, repeaterEl, tracker);

      if (isObservableArray(currentItemsSource) && currentItemsSource !== nextItems) {
        currentItemsSource.off(ObservableArray.changeEvent, arrayChangeHandler);
      }
      currentItemsSource = nextItems;
      if (isObservableArray(currentItemsSource)) {
        currentItemsSource.on(ObservableArray.changeEvent, arrayChangeHandler);
      }

      rebuildItems(nextItems);
    };

    const unregCtx = repeaterEl._registerBindingContextObserver(() => syncItems());
    syncItems();

    return {
      getFirstNode: () => (repeaterEl.destroyed ? null : repeaterEl),
      update: () => {
        for (const u of updaters) u();
        syncItems();
      },
      destroy: () => {
        if (disposed) return;
        disposed = true;
        unregCtx();
        tracker.dispose();
        if (isObservableArray(currentItemsSource)) {
          currentItemsSource.off(ObservableArray.changeEvent, arrayChangeHandler);
        }
        currentItemsSource = undefined;
        for (const reg of itemRegions) {
          reg.destroy();
        }
        itemRegions = [];
        for (const d of disposers) d();
        this.destroyElement(repeaterEl);
      },
    };
  }

  private createTabViewRegion(
    node: XmlElementNode,
    scope: MountFrameScope,
    parentEl: NsXmlElement | null,
    findAnchor: () => NsXmlElement | null,
  ): MountedRegion {
    const tabViewEl = this.createElement(node.tag, scope.stylesheet);
    if (scope.hasOwnBindingContext) {
      tabViewEl.bindingContext = scope.ownBindingContext;
    }
    if (parentEl) {
      this.insertElement(parentEl, tabViewEl, findAnchor());
    }

    const disposers: Array<() => void> = [];
    const updaters: Array<() => void> = [];
    disposers.push(
      tabViewEl._registerBindingContextObserver(() => {
        for (const u of updaters) u();
      }),
    );
    const itemsProp = findDirectPropertyElement(node, 'items');
    const tabItemNodes: XmlElementNode[] = (itemsProp ? itemsProp.children : node.children).filter(
      (c): c is XmlElementNode =>
        c.kind === 'element' &&
        (c.tag.toLowerCase() === 'tabviewitem' || c.tag.toLowerCase() === 'tab-view-item'),
    );

    const headerBar = this.createElement('StackLayout', scope.stylesheet);
    this.applyResolvedAttribute(headerBar, 'orientation', 'horizontal');
    this.applyResolvedAttribute(headerBar, 'height', 44);
    this.insertElement(tabViewEl, headerBar, null);

    const contentHost = this.createElement('StackLayout', scope.stylesheet);
    this.applyResolvedAttribute(contentHost, 'flexGrow', 1);
    this.insertElement(tabViewEl, contentHost, null);

    let selectedIndex = 0;
    const selectedAttr = findElementAttr(node, 'selectedIndex');
    const selectedSpec = selectedAttr !== undefined ? parseBindingAttribute(selectedAttr) : null;

    const tabButtons: NsXmlElement[] = [];
    const tabPanels: NsXmlElement[] = [];
    const panelRegions: MountedRegion[] = [];

    const updateActiveTab = (nextIdx: number): void => {
      const clamped = Math.max(0, Math.min(tabPanels.length - 1, nextIdx));
      selectedIndex = clamped;
      tabPanels.forEach((panel, idx) => {
        this.applyResolvedAttribute(panel, 'display', idx === clamped ? 'flex' : 'none');
      });
    };

    const childScope: MountFrameScope = {
      ...scope,
      element: tabViewEl,
      hasOwnBindingContext: false,
      ownBindingContext: undefined,
    };

    tabItemNodes.forEach((itemNode, idx) => {
      const title = findElementAttr(itemNode, 'title') ?? `Tab ${idx + 1}`;
      const btn = this.createElement('Button', scope.stylesheet);
      this.applyResolvedAttribute(btn, 'text', title);
      this.applyResolvedAttribute(btn, 'flexGrow', 1);
      this.addEventListener(btn, 'tap', () => {
        const oldIdx = selectedIndex;
        updateActiveTab(idx);
        if (selectedSpec?.kind === 'expression' && selectedSpec.twoWay) {
          assignBindingPath(this.resolveEvalScope(scope, tabViewEl), selectedSpec.expression, idx);
        }
        if (oldIdx !== idx) {
          this.dispatchNodeEvent(tabViewEl.id, 'selectedIndexChanged', {
            oldIndex: oldIdx,
            newIndex: idx,
            value: idx,
          });
        }
        scope.onMutate?.();
      });
      this.insertElement(headerBar, btn, null);
      tabButtons.push(btn);

      const panel = this.createElement('StackLayout', scope.stylesheet);
      this.applyResolvedAttribute(panel, 'flexGrow', 1);
      this.insertElement(contentHost, panel, null);
      tabPanels.push(panel);

      for (const childAst of itemNode.children) {
        const reg = this.createChildRegion(childAst, childScope, panel, () => null);
        if (reg) panelRegions.push(reg);
      }
    });

    for (const [attrName, rawVal] of Object.entries(node.attributes)) {
      if (attrName === 'if' || attrName === 'selectedIndex') continue;
      if (isEventAttribute(attrName)) {
        const eventName = normalizeEventAttrName(attrName);
        const handler = this.createEventHandler(tabViewEl, rawVal, scope);
        this.addEventListener(tabViewEl, eventName, handler);
        disposers.push(() => this.removeEventListener(tabViewEl, eventName, handler));
        continue;
      }
      const spec = parseBindingAttribute(rawVal);
      if (spec.kind === 'literal') {
        this.setAttribute(tabViewEl, attrName, spec.value);
      } else {
        const b = this.bindReactiveValue(spec, tabViewEl, scope, (val) => {
          this.applyResolvedAttribute(tabViewEl, attrName, val);
        });
        updaters.push(b.update);
        disposers.push(b.dispose);
      }
    }

    if (selectedSpec) {
      if (selectedSpec.kind === 'literal') {
        const parsed = Number.parseInt(selectedSpec.value, 10);
        updateActiveTab(Number.isFinite(parsed) ? parsed : 0);
      } else {
        const b = this.bindReactiveValue(selectedSpec, tabViewEl, scope, (val) => {
          const parsed = Number(val);
          updateActiveTab(Number.isFinite(parsed) ? Math.trunc(parsed) : 0);
        });
        updaters.push(b.update);
        disposers.push(b.dispose);
      }
    } else {
      updateActiveTab(0);
    }

    return {
      getFirstNode: () => (tabViewEl.destroyed ? null : tabViewEl),
      update: () => {
        for (const u of updaters) u();
        for (const r of panelRegions) r.update();
      },
      destroy: () => {
        for (const r of panelRegions) r.destroy();
        for (const d of disposers) d();
        this.destroyElement(tabViewEl);
      },
    };
  }

  private createCustomComponentRegion(
    callSiteNode: XmlElementNode,
    componentModuleName: string,
    entry: {
      readonly xml?: string | undefined;
      readonly ast?: XmlElementNode | undefined;
      readonly css?: string | undefined;
      readonly codeBehind?: XmlCodeBehindExports | undefined;
    },
    parentScope: MountFrameScope,
    parentEl: NsXmlElement | null,
    findAnchor: () => NsXmlElement | null,
  ): MountedRegion {
    const assets = getCompiledModuleAssets(entry, componentModuleName);
    if (!assets.ast) {
      throw new Error(`XML component "${componentModuleName}" has no XML template`);
    }

    const componentContext = new Observable();
    const disposers: Array<() => void> = [];
    const propUpdaters: Array<() => void> = [];

    const isCallbackProp = (attrName: string, rawVal: string): boolean => {
      if (isEventAttribute(attrName)) return true;
      if (/^(?:on[A-Z]|.*[Tt]ap$|.*[Cc]lick$|.*[Cc]hange$|.*[Pp]ress$)/.test(attrName)) {
        return true;
      }
      if (isCallLikeExpression(rawVal)) return true;
      return false;
    };

    // Evaluate caller props into componentContext
    for (const [attrName, rawVal] of Object.entries(callSiteNode.attributes)) {
      if (attrName === 'if') continue;
      const spec = parseBindingAttribute(rawVal);

      if (spec.kind === 'literal') {
        if (isCallbackProp(attrName, spec.value)) {
          const cb = (...args: unknown[]): unknown =>
            this.invokeAttributeHandler(spec.value, parentScope, parentEl, args[0]);
          componentContext.set(attrName, cb);
        } else {
          // Check if literal name matches a function in parent scope (not overriding standard strings)
          const evalScope = this.resolveEvalScope(parentScope, parentEl);
          const candidateFn = evaluateBindingExpression(spec.value, evalScope);
          if (typeof candidateFn === 'function') {
            const cb = (...args: unknown[]): unknown =>
              this.invokeAttributeHandler(spec.value, parentScope, parentEl, args[0]);
            componentContext.set(attrName, cb);
          } else {
            componentContext.set(attrName, spec.value);
          }
        }
        continue;
      }

      const b = this.bindReactiveValue(spec, parentEl, parentScope, (val) => {
        componentContext.set(attrName, val);
      });
      propUpdaters.push(b.update);
      disposers.push(b.dispose);
    }

    if (typeof entry.codeBehind?.['createViewModel'] === 'function') {
      const customVm = (entry.codeBehind['createViewModel'] as (ctx: Observable) => unknown)(
        componentContext,
      );
      if (customVm && typeof customVm === 'object' && !isObservable(customVm)) {
        for (const [k, v] of Object.entries(customVm)) {
          componentContext.set(k, v);
        }
      }
    }

    const componentScope: MountFrameScope = {
      element: parentEl,
      ownBindingContext: componentContext,
      hasOwnBindingContext: true,
      $value: undefined,
      $index: undefined,
      $parent: parentEl?.bindingContext,
      $parents: parentEl
        ? [{ tag: parentEl.tag, bindingContext: parentEl.bindingContext }, ...parentScope.$parents]
        : parentScope.$parents,
      codeBehind: entry.codeBehind,
      converters: parentScope.converters,
      moduleName: componentModuleName,
      stylesheet: assets.stylesheet,
      onMutate: parentScope.onMutate,
    };

    const innerRegion = this.createInnerElementOrComponentRegion(
      assets.ast,
      componentScope,
      parentEl,
      findAnchor,
      true,
    );

    const componentRoot = innerRegion.getFirstNode();
    if (componentRoot) {
      // Forward shell/layout attributes (`id`, `class`, `style`, `row`, `col`, `width`, `margin`, etc.)
      for (const [attrName, rawVal] of Object.entries(callSiteNode.attributes)) {
        if (!COMPONENT_SHELL_ATTRS.has(attrName)) continue;
        const spec = parseBindingAttribute(rawVal);
        const applyShell = (val: unknown): void => {
          if (attrName === 'class') {
            const tokens = String(val ?? '').split(/\s+/).filter(Boolean);
            for (const tok of tokens) componentRoot.classes.add(tok);
            this.syncElementStyles(componentRoot);
          } else {
            this.applyResolvedAttribute(componentRoot, attrName, val);
          }
        };
        if (spec.kind === 'literal') {
          applyShell(spec.value);
        } else {
          const b = this.bindReactiveValue(spec, parentEl, parentScope, applyShell);
          propUpdaters.push(b.update);
          disposers.push(b.dispose);
        }
      }
    }

    if (parentEl) {
      disposers.push(
        parentEl._registerBindingContextObserver(() => {
          for (const u of propUpdaters) u();
        }),
      );
    }

    return {
      getFirstNode: () => innerRegion.getFirstNode(),
      update: () => {
        for (const u of propUpdaters) u();
        innerRegion.update();
      },
      destroy: () => {
        for (const d of disposers) d();
        innerRegion.destroy();
      },
    };
  }

  private bindReactiveValue(
    spec: BindingSpec,
    targetEl: NsXmlElement | null,
    scope: MountFrameScope,
    onValue: (value: unknown) => void,
  ): { update: () => void; dispose: () => void } {
    let disposed = false;

    const tracker = this.createReactiveTracker(() => {
      if (!disposed) {
        evaluate();
        scope.onMutate?.();
      }
    });

    const evaluate = (): void => {
      if (disposed || (targetEl && targetEl.destroyed)) return;
      const nextValue = this.evaluateTrackedBinding(spec, scope, targetEl, tracker);
      onValue(nextValue);
    };

    evaluate();

    return {
      update: evaluate,
      dispose: () => {
        disposed = true;
        tracker.dispose();
      },
    };
  }

  private createEventHandler(
    el: NsXmlElement,
    rawAttrValue: string,
    scope: MountFrameScope,
  ): NsXmlEventListener {
    return (eventArg: NsXmlEventData) => {
      this.invokeAttributeHandler(rawAttrValue, scope, el, eventArg);
    };
  }

  private invokeAttributeHandler(
    rawAttrValue: string,
    scope: MountFrameScope,
    el: NsXmlElement | null,
    eventArg: unknown,
  ): unknown {
    const spec = parseBindingAttribute(rawAttrValue);
    const evalScope = this.resolveEvalScope(scope, el, undefined, eventArg);

    if (spec.kind === 'expression') {
      if (isCallLikeExpression(spec.expression)) {
        return evaluateBindingExpression(spec.expression, evalScope);
      }
      const fn = evaluateBindingExpression(spec.expression, evalScope);
      if (typeof fn === 'function') {
        return (fn as (...args: unknown[]) => unknown).call(evalScope.bindingContext, eventArg);
      }
      return undefined;
    }

    if (spec.kind === 'literal') {
      const trimmed = spec.value.trim();
      if (!trimmed) return undefined;
      if (isCallLikeExpression(trimmed)) {
        return evaluateBindingExpression(trimmed, evalScope);
      }
      const resolved = this.resolveMethodByName(trimmed, evalScope);
      if (resolved) {
        return resolved.fn.call(resolved.owner, eventArg);
      }
    }
    return undefined;
  }

  private resolveMethodByName(
    name: string,
    scope: BindingEvalScope,
  ): { fn: (...args: unknown[]) => unknown; owner: unknown } | null {
    const ctx = scope.bindingContext;
    if (ctx && (typeof ctx === 'object' || typeof ctx === 'function')) {
      const candidate = isObservable(ctx) ? ctx.get(name) : Reflect.get(ctx, name);
      if (typeof candidate === 'function') {
        return { fn: candidate as (...args: unknown[]) => unknown, owner: ctx };
      }
    }

    if (Array.isArray(scope.$parents)) {
      for (const entry of scope.$parents) {
        const anc =
          typeof entry === 'object' && entry !== null && 'bindingContext' in entry
            ? (entry as XmlAncestorScope).bindingContext
            : entry;
        if (anc && (typeof anc === 'object' || typeof anc === 'function')) {
          const candidate = isObservable(anc) ? anc.get(name) : Reflect.get(anc, name);
          if (typeof candidate === 'function') {
            return { fn: candidate as (...args: unknown[]) => unknown, owner: anc };
          }
        }
      }
    }

    if (scope.codeBehind) {
      const cbFn = Reflect.get(scope.codeBehind, name);
      if (typeof cbFn === 'function') {
        return { fn: cbFn as (...args: unknown[]) => unknown, owner: scope.codeBehind };
      }
    }

    return null;
  }

  private findNextRegionAnchor(
    regions: readonly MountedRegion[],
    startIndex: number,
  ): NsXmlElement | null {
    for (let i = startIndex; i < regions.length; i++) {
      const first = regions[i]?.getFirstNode();
      if (first && !first.destroyed && first.id !== NODE_ID_NULL) {
        return first;
      }
    }
    return null;
  }

  /* ==========================================================================
   * Style Cascade & Property Application
   * ========================================================================== */

  private syncClickableState(node: NsXmlElement): void {
    if (node.id === NODE_ID_NULL || node.destroyed) return;
    const tapCount = node.listeners.get('tap')?.size ?? 0;
    const clickCount = node.listeners.get('click')?.size ?? 0;
    const isClickable = tapCount + clickCount > 0;
    const wasClickable = this.activeClickable.has(node.id);
    if (isClickable !== wasClickable) {
      if (isClickable) {
        this.activeClickable.add(node.id);
      } else {
        this.activeClickable.delete(node.id);
      }
      this.pendingClickable.set(node.id, isClickable);
    }
  }

  private hasAnyDescendantRules(el: NsXmlElement): boolean {
    if (el.componentStylesheet?.hasDescendantRules) return true;
    for (const sheet of getGlobalStylesheets()) {
      if (sheet.hasDescendantRules) return true;
    }
    return false;
  }

  private syncSubtreeStyles(el: NsXmlElement): void {
    this.syncElementStyles(el);
    this.syncChildrenStyles(el);
  }

  private syncChildrenStyles(el: NsXmlElement): void {
    for (const child of el.children) {
      this.syncSubtreeStyles(child);
    }
  }

  private syncElementStyles(el: NsXmlElement): void {
    if (el.id === NODE_ID_NULL || el.destroyed) return;
    if (!el.componentStylesheet && getGlobalStylesheets().length === 0) return;

    const rawMatched = matchElementStyles(el, el.componentStylesheet);
    const nextNormalized = new Map<string, string>();
    for (const [prop, val] of rawMatched) {
      nextNormalized.set(normalizeStyleKey(prop), val);
    }

    for (const prevKey of el.appliedClassStyles.keys()) {
      if (!nextNormalized.has(prevKey) && !el.inlineStyles.has(prevKey)) {
        const explicitAttr = el.explicitStyleAttrs.get(prevKey);
        if (explicitAttr !== undefined) {
          this.applyPropertyOrStyle(el, prevKey, explicitAttr);
        } else {
          this.resetSingleStyleProp(el, prevKey);
        }
      }
    }

    for (const [key, val] of nextNormalized) {
      if (el.inlineStyles.has(key) || el.explicitStyleAttrs.has(key)) continue;
      if (el.appliedClassStyles.get(key) === val) continue;
      this.applyPropertyOrStyle(el, key, val);
    }

    el.appliedClassStyles = nextNormalized;
  }

  private applyInlineStyleString(el: NsXmlElement, value: string): void {
    const parsed = parseInlineStyle(value, el.componentStylesheet?.variables);
    const nextMap = new Map<string, unknown>();
    for (const [prop, propVal] of parsed) {
      nextMap.set(normalizeStyleKey(prop), propVal);
    }
    this.applyInlineStyleDiff(el, nextMap);
  }

  private applyInlineStyleRecord(el: NsXmlElement, record: Record<string, unknown>): void {
    const nextMap = new Map<string, unknown>();
    for (const [prop, propVal] of Object.entries(record)) {
      if (propVal !== undefined && propVal !== null && propVal !== '') {
        nextMap.set(normalizeStyleKey(prop), propVal);
      }
    }
    this.applyInlineStyleDiff(el, nextMap);
  }

  private applyInlineStyleDiff(el: NsXmlElement, nextMap: Map<string, unknown>): void {
    for (const prevKey of el.inlineStyles.keys()) {
      if (!nextMap.has(prevKey)) {
        el.inlineStyles.delete(prevKey);
        const fallback = el.explicitStyleAttrs.get(prevKey) ?? el.appliedClassStyles.get(prevKey);
        if (fallback !== undefined) {
          this.applyPropertyOrStyle(el, prevKey, fallback);
        } else {
          this.resetSingleStyleProp(el, prevKey);
        }
      }
    }
    for (const [sk, sv] of nextMap) {
      const prev = el.inlineStyles.get(sk);
      el.inlineStyles.set(sk, sv);
      if (!Object.is(prev, sv)) {
        this.applyPropertyOrStyle(el, sk, sv);
      }
    }
  }

  private resetSingleStyleProp(el: NsXmlElement, key: string): void {
    if (el.id === NODE_ID_NULL || el.destroyed) return;
    const dimProp = DIM_STYLE_PROPS[key];
    if (dimProp !== undefined) {
      setStyleF32(this.kernel, el.id, dimProp, 0, StyleUnit.AUTO);
      return;
    }
    switch (key) {
      case 'flex':
      case 'flexGrow': {
        const legacyKind = getLegacyLayoutKind(el.tag);
        const isStretchShell =
          legacyKind === LegacyLayoutKind.PAGE ||
          legacyKind === LegacyLayoutKind.FRAME ||
          legacyKind === LegacyLayoutKind.TAB_VIEW;
        setStyleF32(this.kernel, el.id, StyleProp.FLEX_GROW, isStretchShell ? 1 : 0);
        break;
      }
      case 'flexShrink':
        setStyleF32(this.kernel, el.id, StyleProp.FLEX_SHRINK, 1);
        break;
      case 'gap':
        setStyleF32(this.kernel, el.id, StyleProp.GAP, 0);
        break;
      case 'rowGap':
        setStyleF32(this.kernel, el.id, StyleProp.ROW_GAP, 0);
        break;
      case 'columnGap':
        setStyleF32(this.kernel, el.id, StyleProp.COLUMN_GAP, 0);
        break;
      case 'padding':
        setStyleEdgesF32(this.kernel, el.id, StyleProp.PADDING, 0, EdgeMask.ALL);
        break;
      case 'margin':
        setStyleEdgesF32(this.kernel, el.id, StyleProp.MARGIN, 0, EdgeMask.ALL);
        break;
      case 'opacity':
        setHostOpacity(this.kernel, el.id, 1);
        break;
      case 'backgroundColor':
      case 'background':
        setHostBgColor(this.kernel, el.id, 0);
        break;
      case 'visibility':
        setHostVisibility(this.kernel, el.id, HostVisibility.VISIBLE);
        break;
      case 'display': {
        const legacyKind = getLegacyLayoutKind(el.tag);
        setStyleI32(
          this.kernel,
          el.id,
          StyleProp.DISPLAY,
          legacyKind === LegacyLayoutKind.GRID ? DisplayMode.GRID : DisplayMode.FLEX,
        );
        break;
      }
      case 'flexDirection': {
        const legacyKind = getLegacyLayoutKind(el.tag);
        const defaultDir =
          legacyKind === LegacyLayoutKind.FLEXBOX ||
          legacyKind === LegacyLayoutKind.WRAP ||
          legacyKind === LegacyLayoutKind.ACTION_BAR
            ? FlexDirection.ROW
            : FlexDirection.COLUMN;
        setStyleI32(this.kernel, el.id, StyleProp.FLEX_DIRECTION, defaultDir);
        break;
      }
      case 'borderWidth':
        setWidgetProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_WIDTH, f32ToU32(0));
        break;
      case 'borderColor':
        setWidgetProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_COLOR, 0);
        break;
      case 'border':
        setWidgetProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_WIDTH, f32ToU32(0));
        setWidgetProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_COLOR, 0);
        break;
      case 'borderRadius':
      case 'cornerRadius':
        setWidgetProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_RADIUS, f32ToU32(0));
        break;
      case 'fontWeight':
      case 'bold':
        if (el.opcode === WidgetOpcode.TEXT || el.opcode === WidgetOpcode.BUTTON) {
          setWidgetProp(this.kernel, el.id, el.opcode, 6, 0);
        }
        break;
      case 'textAlign':
      case 'textAlignment':
        if (el.opcode === WidgetOpcode.TEXT || el.opcode === WidgetOpcode.BUTTON) {
          setWidgetProp(this.kernel, el.id, el.opcode, 4, 0);
        }
        break;
    }
  }

  private forwardHeadlessGridTemplate(nodeId: NodeId, template: string): void {
    if (this.kernel.backend instanceof JsKernelBackend) {
      this.pendingGridTemplates.set(nodeId, template);
      const layout = this.kernel.backend.getLayoutEngine() as
        | { setGridTemplateColumns?: (id: NodeId, tpl: string) => void }
        | null;
      layout?.setGridTemplateColumns?.(nodeId, template);
    }
  }

  private applyPropertyOrStyle(el: NsXmlElement, key: string, value: unknown): void {
    if (el.id === NODE_ID_NULL || el.destroyed || value === undefined || value === null) return;
    const norm = normalizeStyleKey(key);

    // 1. Dimension layout props
    const dimProp = DIM_STYLE_PROPS[norm];
    if (dimProp !== undefined) {
      const d = parseDim(value);
      if (d) setStyleF32(this.kernel, el.id, dimProp, d.value, d.unit);
      return;
    }

    // 2. Scalar float layout props
    const scalarProp = SCALAR_STYLE_PROPS[norm];
    if (scalarProp !== undefined) {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleF32(this.kernel, el.id, scalarProp, n);
      return;
    }

    // 3. Edge side props (padding*, margin*, inset*)
    const padEdge = PADDING_SIDE_EDGES[norm];
    if (padEdge !== undefined) {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleEdgesF32(this.kernel, el.id, StyleProp.PADDING, n, padEdge);
      return;
    }
    const marginEdge = MARGIN_SIDE_EDGES[norm];
    if (marginEdge !== undefined) {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleEdgesF32(this.kernel, el.id, StyleProp.MARGIN, n, marginEdge);
      return;
    }
    const insetEdge = INSET_SIDE_EDGES[norm];
    if (insetEdge !== undefined) {
      const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
      if (Number.isFinite(n)) setStyleEdgesF32(this.kernel, el.id, StyleProp.INSET, n, insetEdge);
      return;
    }

    // 4. MasonKit string props (`100..112`)
    const masonStrProp = MASON_VIEW_STRING_ATTRS[norm];
    if (masonStrProp !== undefined) {
      const str = String(value).trim();
      if (str) {
        if (norm === 'gridTemplateColumns') {
          this.forwardHeadlessGridTemplate(el.id, str);
        }
        setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, masonStrProp, str);
      }
      return;
    }

    switch (norm) {
      case 'style': {
        if (typeof value === 'string') this.applyInlineStyleString(el, value);
        return;
      }
      case 'display': {
        const m = typeof value === 'number' ? value : DISPLAY[String(value).trim().toLowerCase()];
        if (m !== undefined) setStyleI32(this.kernel, el.id, StyleProp.DISPLAY, m);
        return;
      }
      case 'flexDirection': {
        const m = typeof value === 'number' ? value : FLEX_DIR[String(value).trim().toLowerCase()];
        if (m !== undefined) setStyleI32(this.kernel, el.id, StyleProp.FLEX_DIRECTION, m);
        return;
      }
      case 'flexWrap': {
        const m = typeof value === 'number' ? value : FLEX_WRAP[String(value).trim().toLowerCase()];
        if (m !== undefined) setStyleI32(this.kernel, el.id, StyleProp.FLEX_WRAP, m);
        return;
      }
      case 'justifyContent': {
        const m = typeof value === 'number' ? value : JUSTIFY[String(value).trim().toLowerCase()];
        if (m !== undefined) setStyleI32(this.kernel, el.id, StyleProp.JUSTIFY_CONTENT, m);
        return;
      }
      case 'alignItems': {
        const m = typeof value === 'number' ? value : ALIGN[String(value).trim().toLowerCase()];
        if (m !== undefined) setStyleI32(this.kernel, el.id, StyleProp.ALIGN_ITEMS, m);
        return;
      }
      case 'alignSelf': {
        const m = typeof value === 'number' ? value : ALIGN_SELF[String(value).trim().toLowerCase()];
        if (m !== undefined) setStyleI32(this.kernel, el.id, StyleProp.ALIGN_SELF, m);
        return;
      }
      case 'position': {
        const m =
          typeof value === 'number'
            ? value
            : String(value).trim().toLowerCase() === 'absolute'
              ? PositionType.ABSOLUTE
              : PositionType.RELATIVE;
        setStyleI32(this.kernel, el.id, StyleProp.POSITION_TYPE, m);
        return;
      }
      case 'orientation': {
        applyLegacyOrientation(this.kernel, el.id, el.opcode, value);
        if (el.opcode === WidgetOpcode.SCROLL) {
          const dir = String(value).trim().toLowerCase();
          if (dir === 'horizontal' || dir === 'row') {
            setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'scroll');
            setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'hidden');
          } else if (dir === 'both') {
            setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'scroll');
            setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'scroll');
          } else if (dir === 'vertical' || dir === 'column') {
            setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'hidden');
            setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'scroll');
          }
        }
        return;
      }
      case 'dock': {
        const d = String(value).trim().toLowerCase();
        if (d === 'left') setStyleI32(this.kernel, el.id, StyleProp.ALIGN_SELF, AlignSelf.FLEX_START);
        else if (d === 'right') setStyleI32(this.kernel, el.id, StyleProp.ALIGN_SELF, AlignSelf.FLEX_END);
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
        if (self !== undefined) setStyleI32(this.kernel, el.id, StyleProp.ALIGN_SELF, self);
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
        if (self !== undefined) setStyleI32(this.kernel, el.id, StyleProp.ALIGN_SELF, self);
        return;
      }
      case 'columns': {
        const str = convertLegacyGridTracks(value);
        if (str) {
          this.forwardHeadlessGridTemplate(el.id, str);
          setWidgetStringProp(
            this.kernel,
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
            this.kernel,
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
        if (norm === 'row') el.gridPlacement.row = value;
        else el.gridPlacement.rowSpan = value;
        const placement = formatLegacyGridPlacement(el.gridPlacement.row, el.gridPlacement.rowSpan);
        if (placement) {
          setWidgetStringProp(
            this.kernel,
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
        if (norm === 'col' || norm === 'column') el.gridPlacement.col = value;
        else el.gridPlacement.colSpan = value;
        const placement = formatLegacyGridPlacement(el.gridPlacement.col, el.gridPlacement.colSpan);
        if (placement) {
          setWidgetStringProp(
            this.kernel,
            el.id,
            WidgetOpcode.VIEW,
            MASON_VIEW_STYLE_PROPS.GRID_COLUMN,
            placement,
          );
        }
        return;
      }
      case 'overflow': {
        const str = String(value).trim().toLowerCase();
        if (str) {
          setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, str);
          setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, str);
          if (str === 'hidden' || str === 'clip') setHostClip(this.kernel, el.id, true);
        }
        return;
      }
      case 'overflowX': {
        const str = String(value).trim().toLowerCase();
        if (str) {
          setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, str);
        }
        return;
      }
      case 'overflowY': {
        const str = String(value).trim().toLowerCase();
        if (str) {
          setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, str);
        }
        return;
      }
      case 'padding': {
        const edges = parseEdgeShorthand(value);
        if (edges) {
          for (const e of edges) setStyleEdgesF32(this.kernel, el.id, StyleProp.PADDING, e.amount, e.edge);
        }
        return;
      }
      case 'margin': {
        const edges = parseEdgeShorthand(value);
        if (edges) {
          for (const e of edges) setStyleEdgesF32(this.kernel, el.id, StyleProp.MARGIN, e.amount, e.edge);
        }
        return;
      }
      case 'backgroundColor':
      case 'background': {
        const rgba = parseRgba(value);
        if (rgba !== null) {
          setHostBgColor(this.kernel, el.id, rgba);
        } else if (typeof value === 'string' && value.trim().length > 0) {
          setWidgetStringProp(
            this.kernel,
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
        if (Number.isFinite(n)) setHostOpacity(this.kernel, el.id, n);
        return;
      }
      case 'visibility': {
        const vis =
          typeof value === 'number'
            ? (value as HostVisibility)
            : VISIBILITY[String(value).trim().toLowerCase()];
        if (vis !== undefined) setHostVisibility(this.kernel, el.id, vis);
        return;
      }
      case 'clip':
        setHostClip(this.kernel, el.id, parseBoolAttr(value));
        return;
      case 'text':
      case 'textContent': {
        el.text = String(value);
        if (el.opcode === WidgetOpcode.INPUT) {
          setWidgetStringProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.TEXT, el.text);
        } else {
          const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
          setWidgetStringProp(this.kernel, el.id, textOp, 1, el.text);
        }
        return;
      }
      case 'value': {
        if (el.opcode === WidgetOpcode.INPUT) {
          el.text = String(value);
          setWidgetStringProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.TEXT, el.text);
        } else if (el.opcode === WidgetOpcode.SLIDER) {
          const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
          if (Number.isFinite(n)) {
            setWidgetProp(this.kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.VALUE, f32ToU32(n));
          }
        }
        return;
      }
      case 'hint':
      case 'placeholder':
        setWidgetStringProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.HINT, String(value));
        return;
      case 'keyboardType': {
        const k =
          typeof value === 'number'
            ? value
            : (KEYBOARD_TYPE_MAP[String(value).trim().toLowerCase()] ?? 0);
        setWidgetProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.KEYBOARD_TYPE, (k | 0) >>> 0);
        return;
      }
      case 'secure':
        setWidgetProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.SECURE, parseBoolAttr(value) ? 1 : 0);
        return;
      case 'editable':
        setWidgetProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.EDITABLE, parseBoolAttr(value) ? 1 : 0);
        return;
      case 'maxLength': {
        const n = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
        if (Number.isFinite(n)) {
          setWidgetProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.MAX_LENGTH, Math.max(0, n) >>> 0);
        }
        return;
      }
      case 'focus':
        setWidgetProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.FOCUS, parseBoolAttr(value) ? 1 : 0);
        return;
      case 'placeholderColor':
      case 'hintColor': {
        const rgba = parseRgba(value);
        if (rgba !== null) setWidgetProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.HINT_COLOR, rgba);
        return;
      }
      case 'checked':
        setWidgetProp(this.kernel, el.id, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.CHECKED, parseBoolAttr(value) ? 1 : 0);
        return;
      case 'offBackgroundColor':
      case 'offColor': {
        const rgba = parseRgba(value);
        if (rgba !== null) setWidgetProp(this.kernel, el.id, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.OFF_COLOR, rgba);
        return;
      }
      case 'minValue':
      case 'min': {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) {
          setWidgetProp(this.kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.MIN_VALUE, f32ToU32(n));
        }
        return;
      }
      case 'maxValue':
      case 'max': {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) {
          setWidgetProp(this.kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.MAX_VALUE, f32ToU32(n));
        }
        return;
      }
      case 'step': {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) {
          setWidgetProp(this.kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.STEP, f32ToU32(n));
        }
        return;
      }
      case 'enabled':
      case 'isEnabled': {
        const flag = parseBoolAttr(value) ? 1 : 0;
        if (el.opcode === WidgetOpcode.SWITCH) {
          setWidgetProp(this.kernel, el.id, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.ENABLED, flag);
        } else if (el.opcode === WidgetOpcode.SLIDER) {
          setWidgetProp(this.kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.ENABLED, flag);
        } else if (el.opcode === WidgetOpcode.INPUT) {
          setWidgetProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.EDITABLE, flag);
        }
        return;
      }
      case 'fontSize': {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) {
          if (el.opcode === WidgetOpcode.INPUT) {
            setWidgetProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.FONT_SIZE, f32ToU32(n));
          } else {
            const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
            setWidgetProp(this.kernel, el.id, textOp, 2, f32ToU32(n));
          }
        }
        return;
      }
      case 'color': {
        const rgba = parseRgba(value);
        if (rgba !== null) {
          if (el.opcode === WidgetOpcode.INPUT) {
            setWidgetProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.COLOR, rgba);
          } else if (el.opcode === WidgetOpcode.SWITCH) {
            setWidgetProp(this.kernel, el.id, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.COLOR, rgba);
          } else if (el.opcode === WidgetOpcode.SLIDER) {
            setWidgetProp(this.kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.COLOR, rgba);
          } else {
            const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
            setWidgetProp(this.kernel, el.id, textOp, 3, rgba);
          }
        }
        return;
      }
      case 'textAlign':
      case 'textAlignment': {
        const align =
          typeof value === 'number' ? value : TEXT_ALIGN[String(value).trim().toLowerCase()];
        if (align !== undefined) {
          const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
          setWidgetProp(this.kernel, el.id, textOp, 4, (align | 0) >>> 0);
        }
        return;
      }
      case 'textWrap': {
        const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        setWidgetProp(this.kernel, el.id, textOp, 5, parseBoolAttr(value) ? 0 : 1);
        return;
      }
      case 'maxLines': {
        const n = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
        if (Number.isFinite(n)) {
          const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
          setWidgetProp(this.kernel, el.id, textOp, 5, (n | 0) >>> 0);
        }
        return;
      }
      case 'bold': {
        const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        setWidgetProp(this.kernel, el.id, textOp, 6, parseBoolAttr(value) ? 1 : 0);
        return;
      }
      case 'fontWeight': {
        const s = String(value).trim().toLowerCase();
        const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        const parsed = Number.parseInt(s, 10);
        if (Number.isFinite(parsed) && parsed >= 100 && parsed <= 900) {
          setWidgetProp(this.kernel, el.id, textOp, 6, parsed >>> 0);
        } else {
          const isBold = s === 'bold' || s === 'semibold';
          setWidgetProp(this.kernel, el.id, textOp, 6, isBold ? 1 : 0);
        }
        return;
      }
      case 'src':
        setWidgetStringProp(this.kernel, el.id, WidgetOpcode.IMAGE, 1, String(value));
        return;
      case 'stretch':
      case 'objectFit': {
        const raw = String(value).trim();
        const mode = typeof value === 'number' ? value : (IMAGE_STRETCH[raw] ?? IMAGE_STRETCH[raw.toLowerCase()]);
        if (mode !== undefined) setWidgetProp(this.kernel, el.id, WidgetOpcode.IMAGE, 2, (mode | 0) >>> 0);
        return;
      }
      case 'tintColor': {
        const rgba = parseRgba(value);
        if (rgba !== null) setWidgetProp(this.kernel, el.id, WidgetOpcode.IMAGE, 3, rgba);
        return;
      }
      case 'cornerRadius':
      case 'borderRadius': {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) {
          setWidgetProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_RADIUS, f32ToU32(n));
        }
        return;
      }
      case 'borderWidth': {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) {
          setWidgetProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_WIDTH, f32ToU32(n));
        }
        return;
      }
      case 'borderColor': {
        const rgba = parseRgba(value);
        if (rgba !== null) {
          setWidgetProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_COLOR, rgba);
        }
        return;
      }
      case 'border': {
        if (typeof value === 'string') {
          for (const part of value.trim().split(/\s+/)) {
            const rgba = parseRgba(part);
            if (rgba !== null) {
              setWidgetProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_COLOR, rgba);
              continue;
            }
            const width = Number.parseFloat(part);
            if (Number.isFinite(width)) {
              setWidgetProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_WIDTH, f32ToU32(width));
            }
          }
        }
        return;
      }
      // Lazy native accessibility host opcodes (0x64 / 0x65)
      case 'accessible':
      case 'accessibilityEnabled':
        setHostA11yI32(this.kernel, el.id, A11yProp.ENABLED, parseBoolAttr(value) ? 1 : 0);
        return;
      case 'accessibilityHidden':
      case 'ariaHidden':
        setHostA11yI32(this.kernel, el.id, A11yProp.HIDDEN, parseBoolAttr(value) ? 1 : 0);
        return;
      case 'accessibilityRole':
      case 'role': {
        const role =
          typeof value === 'number'
            ? value
            : (A11Y_ROLE_MAP[String(value).trim().toLowerCase()] ?? A11yRole.NONE);
        setHostA11yI32(this.kernel, el.id, A11yProp.ROLE, role);
        return;
      }
      case 'accessibilityState': {
        const state =
          typeof value === 'number'
            ? value
            : (A11Y_STATE_MAP[String(value).trim().toLowerCase()] ?? A11yState.NORMAL);
        setHostA11yI32(this.kernel, el.id, A11yProp.STATE, state);
        return;
      }
      case 'accessibilityLiveRegion':
      case 'ariaLive': {
        const live =
          typeof value === 'number'
            ? value
            : (A11Y_LIVE_MAP[String(value).trim().toLowerCase()] ?? A11yLiveRegion.NONE);
        setHostA11yI32(this.kernel, el.id, A11yProp.LIVE_REGION, live);
        return;
      }
      case 'accessibilityHeading':
        setHostA11yI32(this.kernel, el.id, A11yProp.HEADING, parseBoolAttr(value) ? 1 : 0);
        return;
      case 'accessibilityLabel':
      case 'ariaLabel':
        setHostA11yStr(this.kernel, el.id, A11yProp.LABEL, String(value));
        return;
      case 'accessibilityHint':
        setHostA11yStr(this.kernel, el.id, A11yProp.HINT, String(value));
        return;
      case 'accessibilityValue':
        setHostA11yStr(this.kernel, el.id, A11yProp.VALUE, String(value));
        return;
      case 'accessibilityIdentifier':
      case 'testId':
      case 'testID':
        setHostA11yStr(this.kernel, el.id, A11yProp.IDENTIFIER, String(value));
        return;
    }
  }
}

function getItemsLength(items: unknown): number {
  if (!items) return 0;
  if (Array.isArray(items) || isObservableArray(items)) return items.length;
  if (typeof items === 'object' && 'length' in items && typeof (items as { length: unknown }).length === 'number') {
    return (items as { length: number }).length;
  }
  return 0;
}

function getItemAt(items: unknown, index: number): unknown {
  if (!items) return undefined;
  if (isObservableArray(items)) return items.getItem(index);
  if (Array.isArray(items)) return items[index];
  if (typeof items === 'object') {
    const withGetItem = items as { getItem?: (i: number) => unknown };
    if (typeof withGetItem.getItem === 'function') return withGetItem.getItem(index);
    return Reflect.get(items, index);
  }
  return undefined;
}
