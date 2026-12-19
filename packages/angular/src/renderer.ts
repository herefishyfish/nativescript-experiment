import {
  RendererFactory2,
  Sanitizer,
  type ListenerOptions,
  type Renderer2,
  type RendererStyleFlags2,
  type RendererType2,
  type SecurityContext,
} from '@angular/core';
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
} from './context.js';
import {
  LegacyLayoutKind,
  applyLegacyContainerDefaults,
  applyLegacyOrientation,
  convertLegacyGridTracks,
  formatLegacyGridPlacement,
} from './legacy.js';
import { DEFAULT_TAG_OPCODES, getRegisteredElementOpcode } from './registry.js';
import {
  compileStylesheet,
  getGlobalStylesheets,
  matchElementStyles,
  type CompiledStylesheet,
} from './styles.js';

export interface NsAngularNode {
  id: NodeId;
  readonly opcode: number;
  readonly tag: string;
  readonly kind: 'element' | 'text' | 'comment';
  backendId?: number;
  parent: NsAngularNode | null;
  readonly children: NsAngularNode[];
  readonly attributes: Map<string, string>;
  readonly classes: Set<string>;
  readonly listeners: Map<string, Set<(event: unknown) => boolean | void>>;
  readonly inlineStyles: Map<string, unknown>;
  appliedClassStyles: Map<string, string>;
  componentStylesheet: CompiledStylesheet | null;
  isComponentHost: boolean;
  value: string;
  destroyed: boolean;
}

export interface NsAngularRendererOptions {
  /** Optional default layout backend (`'standard'`, `'mason'`, `'yoga'`, or numeric ID). */
  backend?: LayoutBackendSpec | undefined;
  customTags?: Readonly<Record<string, number>> | undefined;
  /**
   * Optional host hook notified after SAB ring flush whenever a node gains or
   * loses interactive `tap`/`click` listeners (e.g. `NsAndroidRuntime.setNodeClickable`).
   */
  onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined;
  /**
   * Optional hook invoked at the end of every `RendererFactory2.end()` flush cycle
   * after MasonKit layout and SAB drain complete.
   */
  onAfterFlush?: ((drained: number) => void) | undefined;
}

const VIRTUAL_TAGS = new Set<string>(['router-outlet']);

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

function isTextAggregatingOpcode(opcode: number): boolean {
  return opcode === WidgetOpcode.TEXT || opcode === WidgetOpcode.BUTTON;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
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

function normalizeStyleKey(key: string): string {
  return key.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
}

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

function parseBoolAttr(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const s = String(value ?? '').trim().toLowerCase();
  return s === '' || s === 'true' || s === '1' || s === 'yes';
}

export function isNsAngularNode(value: unknown): value is NsAngularNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'opcode' in value &&
    'children' in value &&
    'listeners' in value
  );
}

/**
 * Pass-through native `Sanitizer` for non-DOM NativeScript V8 runtimes.
 */
export class NsNativeSanitizer extends Sanitizer {
  override sanitize(_context: SecurityContext, value: {} | string | null): string | null {
    if (value === null || value === undefined) return null;
    return String(value);
  }
}

/**
 * Angular `Renderer2`-compatible host renderer over `@ns-experiment/kernel`'s
 * flat `NodeId` SAB intrinsics.
 *
 * Supports real Angular AOT HTML templates with traditional MasonKit web-shaped
 * elements (`<Scroll>`, `<main>`, `<header>`, `<section>`, `<footer>`, `<div>`,
 * `<span>`, `<button>`, `<img>`), component CSS stylesheets (`styleUrl` / `styles`
 * / `class` / `[class.*]`), `#text` aggregation onto `<text>`/`<span>`/`<button>`,
 * CSS Flexbox + Grid, and `(tap)` listeners wired to native host clickability.
 */
export class NsAngularRenderer implements Renderer2 {
  readonly data: Record<string, unknown> = Object.create(null);
  private readonly kernel: Kernel;
  private readonly customTagMap: Record<string, number>;
  private readonly onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined;
  private readonly nodesById = new Map<NodeId, NsAngularNode>();
  private readonly activeClickable = new Set<NodeId>();
  private readonly pendingClickable = new Map<NodeId, boolean>();
  private readonly onTapPropUnlisten = new Map<NodeId, () => void>();
  private readonly absoluteLayoutNodes = new WeakSet<NsAngularNode>();
  private readonly gridPlacements = new WeakMap<
    NsAngularNode,
    { row?: unknown; rowSpan?: unknown; col?: unknown; colSpan?: unknown }
  >();
  private rootHostNode: NsAngularNode | null = null;

  constructor(kernel: Kernel, options: NsAngularRendererOptions = {}) {
    this.kernel = kernel;
    if (options.backend !== undefined) {
      setDefaultLayoutBackend(options.backend);
    }
    this.customTagMap = {
      ...(options.customTags ?? {}),
    };
    this.onNodeClickableChange = options.onNodeClickableChange;
  }

  /** Configures a pre-created root host node returned by `selectRootElement()`. */
  setRootHostNode(node: NsAngularNode | null): void {
    this.rootHostNode = node;
  }

  destroy(): void {
    // Lifecycle hook matching Angular Renderer2; kernel destruction is owned by the host.
  }

  getNodeById(nodeId: NodeId): NsAngularNode | undefined {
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

  private resolveTagOpcode(name: string): number {
    const lower = name.toLowerCase();
    const custom = this.customTagMap[name] ?? this.customTagMap[lower];
    if (custom !== undefined) return custom;
    const registered = getRegisteredElementOpcode(name);
    if (registered !== undefined) return registered;
    return DEFAULT_TAG_OPCODES[name] ?? DEFAULT_TAG_OPCODES[lower] ?? WidgetOpcode.VIEW;
  }

  createElement(
    name: string,
    _namespace?: string | null,
    componentSheet: CompiledStylesheet | null = null,
    backend?: LayoutBackendSpec,
  ): NsAngularNode {
    const lower = name.toLowerCase();
    if (VIRTUAL_TAGS.has(lower)) {
      return {
        id: NODE_ID_NULL,
        opcode: 0,
        tag: name,
        kind: 'element',
        backendId: 0,
        parent: null,
        children: [],
        attributes: new Map(),
        classes: new Set(),
        listeners: new Map(),
        inlineStyles: new Map(),
        appliedClassStyles: new Map(),
        componentStylesheet: componentSheet,
        isComponentHost: false,
        value: '',
        destroyed: false,
      };
    }

    const opcode = this.resolveTagOpcode(name);
    const backendId = backend !== undefined ? resolveLayoutBackendId(backend) : 0;
    const flags = backendId !== 0 ? encodeCreateNodeFlags(backendId) : 0;
    const id = createNode(this.kernel, opcode, flags);
    const node: NsAngularNode = {
      id,
      opcode,
      tag: name,
      kind: 'element',
      backendId,
      parent: null,
      children: [],
      attributes: new Map(),
      classes: new Set(),
      listeners: new Map(),
      inlineStyles: new Map(),
      appliedClassStyles: new Map(),
      componentStylesheet: componentSheet,
      isComponentHost: false,
      value: '',
      destroyed: false,
    };
    this.nodesById.set(id, node);
    const legacyKind = applyLegacyContainerDefaults(this.kernel, id, name);
    if (legacyKind === LegacyLayoutKind.ABSOLUTE) {
      this.absoluteLayoutNodes.add(node);
    }
    if (componentSheet || getGlobalStylesheets().length > 0) {
      this.syncElementStyles(node);
    }
    return node;
  }

  private rebindElementBackend(el: NsAngularNode, spec: LayoutBackendSpec): void {
    if (el.kind !== 'element' || el.id === NODE_ID_NULL || el.destroyed) return;
    const nextBackendId = resolveLayoutBackendId(spec);
    if ((el.backendId ?? 0) === nextBackendId) return;

    const oldId = el.id;
    const parent = el.parent;
    const siblingIdx = parent ? parent.children.indexOf(el) : -1;
    const wasClickable = this.activeClickable.has(oldId);

    if (parent && parent.id !== NODE_ID_NULL) {
      removeChild(this.kernel, parent.id, oldId);
    }
    this.nodesById.delete(oldId);
    this.activeClickable.delete(oldId);
    this.pendingClickable.delete(oldId);
    destroyNode(this.kernel, oldId);

    const flags = nextBackendId !== 0 ? encodeCreateNodeFlags(nextBackendId) : 0;
    const newId = createNode(this.kernel, el.opcode, flags);
    el.id = newId;
    el.backendId = nextBackendId;
    this.nodesById.set(newId, el);

    const legacyKind = applyLegacyContainerDefaults(this.kernel, newId, el.tag);
    if (legacyKind === LegacyLayoutKind.ABSOLUTE) {
      this.absoluteLayoutNodes.add(el);
    }
    el.appliedClassStyles.clear();
    if (el.componentStylesheet || getGlobalStylesheets().length > 0) {
      this.syncElementStyles(el);
    }
    for (const [k, v] of el.attributes) {
      if (k === 'backend' || k === 'class' || k === 'style') continue;
      this.applyPropertyOrStyle(el, k, v);
    }
    for (const [k, v] of el.inlineStyles) {
      this.applyPropertyOrStyle(el, k, v);
    }
    if (isTextAggregatingOpcode(el.opcode) && el.value) {
      setWidgetStringProp(this.kernel, newId, el.opcode, 1, el.value);
    }
    if (wasClickable) {
      this.activeClickable.add(newId);
      this.pendingClickable.set(newId, true);
    }
    for (const child of el.children) {
      if (child.id !== NODE_ID_NULL) {
        appendChild(this.kernel, newId, child.id);
      }
    }
    if (parent && parent.id !== NODE_ID_NULL) {
      const anchorId =
        siblingIdx !== -1 ? this.findNextRealAnchorId(parent, siblingIdx + 1) : NODE_ID_NULL;
      if (anchorId !== NODE_ID_NULL) {
        insertBefore(this.kernel, parent.id, newId, anchorId);
      } else {
        appendChild(this.kernel, parent.id, newId);
      }
    }
  }

  attachComponentStylesheet(host: NsAngularNode, sheet: CompiledStylesheet): void {
    host.componentStylesheet = sheet;
    host.isComponentHost = true;
    this.syncElementStyles(host);
  }

  /**
   * Creates a `#text` node. Deferred materialization prevents allocating child
   * `NodeId`s when Angular appends `#text` nodes inside `<text>`/`<span>`/`<button>`
   * while lazily materializing standalone `#text` nodes mounted directly inside containers.
   */
  createText(value: string): NsAngularNode {
    return {
      id: NODE_ID_NULL,
      opcode: WidgetOpcode.TEXT,
      tag: '#text',
      kind: 'text',
      parent: null,
      children: [],
      attributes: new Map(),
      classes: new Set(),
      listeners: new Map(),
      inlineStyles: new Map(),
      appliedClassStyles: new Map(),
      componentStylesheet: null,
      isComponentHost: false,
      value,
      destroyed: false,
    };
  }

  createTextNode(value: string): NsAngularNode {
    return this.createText(value);
  }

  createComment(value: string): NsAngularNode {
    return {
      id: NODE_ID_NULL,
      opcode: 0,
      tag: '#comment',
      kind: 'comment',
      parent: null,
      children: [],
      attributes: new Map(),
      classes: new Set(),
      listeners: new Map(),
      inlineStyles: new Map(),
      appliedClassStyles: new Map(),
      componentStylesheet: null,
      isComponentHost: false,
      value,
      destroyed: false,
    };
  }

  selectRootElement(
    selectorOrNode: string | NsAngularNode,
    preserveContent = false,
  ): NsAngularNode {
    if (isNsAngularNode(selectorOrNode)) {
      if (!preserveContent && selectorOrNode.children.length > 0) {
        const existing = [...selectorOrNode.children];
        for (const child of existing) {
          this.removeChild(selectorOrNode, child);
        }
      }
      return selectorOrNode;
    }
    if (this.rootHostNode && !this.rootHostNode.destroyed) {
      if (!preserveContent && this.rootHostNode.children.length > 0) {
        const existing = [...this.rootHostNode.children];
        for (const child of existing) {
          this.removeChild(this.rootHostNode, child);
        }
      }
      return this.rootHostNode;
    }
    return this.createElement(
      typeof selectorOrNode === 'string' && selectorOrNode ? selectorOrNode : 'view',
    );
  }

  destroyNode = (node: NsAngularNode | null): void => {
    if (!node || !isNsAngularNode(node) || node.destroyed) return;
    if (node.children.length > 0) {
      const childrenCopy = [...node.children];
      for (const child of childrenCopy) {
        this.destroyNode(child);
      }
    }
    const parent = node.parent;
    if (parent) {
      const idx = parent.children.indexOf(node);
      if (idx !== -1) parent.children.splice(idx, 1);
      if (parent.id !== NODE_ID_NULL && node.id !== NODE_ID_NULL) {
        removeChild(this.kernel, parent.id, node.id);
      } else if (node.kind === 'text' && isTextAggregatingOpcode(parent.opcode)) {
        this.syncTextElementContent(parent);
      }
      node.parent = null;
    }
    node.destroyed = true;
    node.listeners.clear();
    if (node.id !== NODE_ID_NULL) {
      this.nodesById.delete(node.id);
      this.activeClickable.delete(node.id);
      this.pendingClickable.delete(node.id);
      this.onTapPropUnlisten.delete(node.id);
      destroyNode(this.kernel, node.id);
    }
  };

  appendChild(parent: NsAngularNode, newChild: NsAngularNode): void {
    this.detachLocal(newChild);
    newChild.parent = parent;
    parent.children.push(newChild);

    if (newChild.kind === 'text') {
      if (isTextAggregatingOpcode(parent.opcode)) {
        this.syncTextElementContent(parent);
        return;
      }
      if (newChild.id === NODE_ID_NULL && newChild.value.trim().length === 0) {
        return;
      }
      this.materializeTextNode(newChild);
    }

    if (parent.id !== NODE_ID_NULL && newChild.id !== NODE_ID_NULL) {
      if (
        this.absoluteLayoutNodes.has(parent) &&
        !newChild.inlineStyles.has('position') &&
        !newChild.attributes.has('position')
      ) {
        setStyleI32(this.kernel, newChild.id, StyleProp.POSITION_TYPE, PositionType.ABSOLUTE);
      }
      appendChild(this.kernel, parent.id, newChild.id);
    }

    if (newChild.kind === 'element' && this.hasAnyDescendantRules(newChild)) {
      this.syncSubtreeStyles(newChild);
    }
  }

  insertBefore(
    parent: NsAngularNode,
    newChild: NsAngularNode,
    refChild: NsAngularNode | null,
    _isMove?: boolean,
  ): void {
    this.detachLocal(newChild);
    newChild.parent = parent;
    const idx = refChild ? parent.children.indexOf(refChild) : -1;
    if (idx !== -1) {
      parent.children.splice(idx, 0, newChild);
    } else {
      parent.children.push(newChild);
    }

    if (newChild.kind === 'text') {
      if (isTextAggregatingOpcode(parent.opcode)) {
        this.syncTextElementContent(parent);
        return;
      }
      if (newChild.id === NODE_ID_NULL && newChild.value.trim().length === 0) {
        return;
      }
      this.materializeTextNode(newChild);
    }

    if (parent.id !== NODE_ID_NULL && newChild.id !== NODE_ID_NULL) {
      if (
        this.absoluteLayoutNodes.has(parent) &&
        !newChild.inlineStyles.has('position') &&
        !newChild.attributes.has('position')
      ) {
        setStyleI32(this.kernel, newChild.id, StyleProp.POSITION_TYPE, PositionType.ABSOLUTE);
      }
      const insertIdx = idx !== -1 ? idx : parent.children.length - 1;
      const anchorId = this.findNextRealAnchorId(parent, insertIdx + 1);
      if (anchorId !== NODE_ID_NULL) {
        insertBefore(this.kernel, parent.id, newChild.id, anchorId);
      } else {
        appendChild(this.kernel, parent.id, newChild.id);
      }
    }

    if (newChild.kind === 'element' && this.hasAnyDescendantRules(newChild)) {
      this.syncSubtreeStyles(newChild);
    }
  }

  insertNode(parent: NsAngularNode, child: NsAngularNode, anchor?: NsAngularNode | null): void {
    this.insertBefore(parent, child, anchor ?? null);
  }

  removeChild(
    parent: NsAngularNode | null,
    oldChild: NsAngularNode,
    _isHostElement?: boolean,
    _requireSynchronousElementRemoval?: boolean,
  ): void {
    const resolvedParent = parent ?? oldChild.parent;
    if (resolvedParent) {
      const idx = resolvedParent.children.indexOf(oldChild);
      if (idx !== -1) resolvedParent.children.splice(idx, 1);
      if (resolvedParent.id !== NODE_ID_NULL && oldChild.id !== NODE_ID_NULL) {
        removeChild(this.kernel, resolvedParent.id, oldChild.id);
      } else if (oldChild.kind === 'text' && isTextAggregatingOpcode(resolvedParent.opcode)) {
        this.syncTextElementContent(resolvedParent);
      }
    }
    oldChild.parent = null;
  }

  removeNode(parent: NsAngularNode, child: NsAngularNode): void {
    this.removeChild(parent, child);
    this.destroyNode(child);
  }

  parentNode(node: NsAngularNode): NsAngularNode | null {
    return node.parent;
  }

  nextSibling(node: NsAngularNode): NsAngularNode | null {
    if (!node.parent) return null;
    const idx = node.parent.children.indexOf(node);
    return idx !== -1 ? (node.parent.children[idx + 1] ?? null) : null;
  }

  setAttribute(el: NsAngularNode, name: string, value: string, _namespace?: string | null): void {
    el.attributes.set(name, value);
    if (name === 'backend') {
      this.rebindElementBackend(el, value as LayoutBackendSpec);
      return;
    }
    if (name === 'class') {
      el.classes.clear();
      for (const token of value.split(/\s+/)) {
        if (token) el.classes.add(token);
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
    this.applyPropertyOrStyle(el, name, value);
  }

  removeAttribute(el: NsAngularNode, name: string, _namespace?: string | null): void {
    el.attributes.delete(name);
    if (name === 'class') {
      el.classes.clear();
      this.syncElementStyles(el);
      if (this.hasAnyDescendantRules(el) && el.children.length > 0) {
        this.syncChildrenStyles(el);
      }
      return;
    }
    if (name === 'bold') {
      this.applyPropertyOrStyle(el, 'bold', false);
    }
  }

  addClass(el: NsAngularNode, name: string): void {
    if (!name || el.classes.has(name)) return;
    el.classes.add(name);
    this.syncElementStyles(el);
    if (this.hasAnyDescendantRules(el) && el.children.length > 0) {
      this.syncChildrenStyles(el);
    }
  }

  removeClass(el: NsAngularNode, name: string): void {
    if (!name || !el.classes.has(name)) return;
    el.classes.delete(name);
    this.syncElementStyles(el);
    if (this.hasAnyDescendantRules(el) && el.children.length > 0) {
      this.syncChildrenStyles(el);
    }
  }

  setStyle(el: NsAngularNode, style: string, value: unknown, _flags?: RendererStyleFlags2): void {
    if (value === null || value === undefined || value === '') {
      this.removeStyle(el, style);
      return;
    }
    if (el.kind === 'text' && el.id === NODE_ID_NULL) {
      this.materializeTextNode(el);
    }
    const key = normalizeStyleKey(style);
    el.inlineStyles.set(key, value);
    this.applyPropertyOrStyle(el, key, value);
  }

  removeStyle(el: NsAngularNode, style: string, _flags?: RendererStyleFlags2): void {
    if (el.id === NODE_ID_NULL || el.destroyed) return;
    const key = normalizeStyleKey(style);
    el.inlineStyles.delete(key);
    const classFallback = el.appliedClassStyles.get(key);
    if (classFallback !== undefined) {
      this.applyPropertyOrStyle(el, key, classFallback);
      return;
    }
    this.resetSingleStyleProp(el, key);
  }

  setProperty(el: NsAngularNode, name: string, value: unknown): void {
    if (el.kind === 'text' && el.id === NODE_ID_NULL) {
      this.materializeTextNode(el);
    }
    if (name === 'backend') {
      el.attributes.set('backend', String(value ?? ''));
      this.rebindElementBackend(el, value as LayoutBackendSpec);
      return;
    }
    if (name === 'className' && typeof value === 'string') {
      this.setAttribute(el, 'class', value);
      return;
    }
    this.applyPropertyOrStyle(el, name, value);
  }

  setProp(el: NsAngularNode, name: string, value: unknown): void {
    this.setProperty(el, name, value);
  }

  setValue(node: NsAngularNode, value: string): void {
    node.value = value;
    if (node.kind === 'text' && node.parent && isTextAggregatingOpcode(node.parent.opcode)) {
      this.syncTextElementContent(node.parent);
      return;
    }
    if (node.kind === 'text' && node.id === NODE_ID_NULL && node.parent && value.trim().length > 0) {
      this.materializeTextNode(node);
      if (node.parent.id !== NODE_ID_NULL && node.id !== NODE_ID_NULL) {
        const idx = node.parent.children.indexOf(node);
        const anchorId = idx !== -1 ? this.findNextRealAnchorId(node.parent, idx + 1) : NODE_ID_NULL;
        if (anchorId !== NODE_ID_NULL) {
          insertBefore(this.kernel, node.parent.id, node.id, anchorId);
        } else {
          appendChild(this.kernel, node.parent.id, node.id);
        }
      }
      return;
    }
    if (node.id !== NODE_ID_NULL) {
      setWidgetStringProp(this.kernel, node.id, WidgetOpcode.TEXT, 1, value);
    }
  }

  listen(
    target: 'window' | 'document' | 'body' | NsAngularNode,
    eventName: string,
    callback: (event: unknown) => boolean | void,
    _options?: ListenerOptions,
  ): () => void {
    if (!isNsAngularNode(target)) {
      return () => {};
    }
    let bucket = target.listeners.get(eventName);
    if (!bucket) {
      bucket = new Set();
      target.listeners.set(eventName, bucket);
    }
    bucket.add(callback);
    if (eventName === 'tap' || eventName === 'click') {
      this.syncClickableState(target);
    }
    return () => {
      bucket?.delete(callback);
      if (eventName === 'tap' || eventName === 'click') {
        this.syncClickableState(target);
      }
    };
  }

  dispatchEvent(target: NsAngularNode, eventName: string, event: unknown): void {
    const bucket = target.listeners.get(eventName);
    if (bucket) {
      for (const cb of [...bucket]) {
        cb(event);
      }
    }
    if (eventName === 'tap') {
      const clickBucket = target.listeners.get('click');
      if (clickBucket) {
        for (const cb of [...clickBucket]) {
          cb(event);
        }
      }
    } else if (eventName === 'click') {
      const tapBucket = target.listeners.get('tap');
      if (tapBucket) {
        for (const cb of [...tapBucket]) {
          cb(event);
        }
      }
    } else if (eventName === 'textChange') {
      const inputBucket = target.listeners.get('input');
      if (inputBucket) {
        for (const cb of [...inputBucket]) {
          cb(event);
        }
      }
    } else if (eventName === 'input') {
      const textChangeBucket = target.listeners.get('textChange');
      if (textChangeBucket) {
        for (const cb of [...textChangeBucket]) {
          cb(event);
        }
      }
    }
  }

  dispatchNodeEvent(
    nodeId: NodeId,
    eventName: string,
    event: unknown = { nodeId, eventName },
  ): boolean {
    const node = this.nodesById.get(nodeId);
    if (!node || node.destroyed) return false;
    const primary = node.listeners.get(eventName);
    const fallback =
      eventName === 'tap'
        ? node.listeners.get('click')
        : eventName === 'click'
          ? node.listeners.get('tap')
          : eventName === 'textChange'
            ? node.listeners.get('input')
            : eventName === 'input'
              ? node.listeners.get('textChange')
              : undefined;
    const hasPrimary = primary !== undefined && primary.size > 0;
    const hasFallback = fallback !== undefined && fallback.size > 0;
    if (!hasPrimary && !hasFallback) return false;
    this.dispatchEvent(node, eventName, event);
    return true;
  }

  mount(root: NsAngularNode, viewport?: { width: number; height: number }): number {
    setRoot(this.kernel, root.id);
    if (viewport) {
      computeLayout(this.kernel, root.id, viewport.width, viewport.height);
    }
    return flush(this.kernel);
  }

  flush(): number {
    return flush(this.kernel);
  }

  private hasAnyDescendantRules(el: NsAngularNode): boolean {
    if (el.componentStylesheet?.hasDescendantRules) return true;
    for (const sheet of getGlobalStylesheets()) {
      if (sheet.hasDescendantRules) return true;
    }
    return false;
  }

  private syncSubtreeStyles(el: NsAngularNode): void {
    if (el.kind === 'element') {
      this.syncElementStyles(el);
    }
    for (const child of el.children) {
      if (child.kind === 'element') {
        this.syncSubtreeStyles(child);
      }
    }
  }

  private syncChildrenStyles(el: NsAngularNode): void {
    for (const child of el.children) {
      if (child.kind === 'element') {
        this.syncSubtreeStyles(child);
      }
    }
  }

  private syncElementStyles(el: NsAngularNode): void {
    if (el.id === NODE_ID_NULL || el.destroyed) return;
    if (!el.componentStylesheet && getGlobalStylesheets().length === 0) return;

    const rawMatched = matchElementStyles(el, el.componentStylesheet);
    const nextNormalized = new Map<string, string>();
    for (const [prop, val] of rawMatched) {
      nextNormalized.set(normalizeStyleKey(prop), val);
    }

    // Reset previously applied class styles that no longer match and aren't overridden inline
    for (const prevKey of el.appliedClassStyles.keys()) {
      if (!nextNormalized.has(prevKey) && !el.inlineStyles.has(prevKey)) {
        this.resetSingleStyleProp(el, prevKey);
      }
    }

    // Apply new/changed class styles unless overridden by inline styles
    for (const [key, val] of nextNormalized) {
      if (el.inlineStyles.has(key)) continue;
      if (el.appliedClassStyles.get(key) === val) continue;
      this.applyPropertyOrStyle(el, key, val);
    }

    el.appliedClassStyles = nextNormalized;
  }

  private applyInlineStyleString(el: NsAngularNode, value: string): void {
    for (const decl of value.split(';')) {
      const colon = decl.indexOf(':');
      if (colon === -1) continue;
      const prop = decl.slice(0, colon).trim();
      const propVal = decl.slice(colon + 1).trim();
      if (prop && propVal) {
        const key = normalizeStyleKey(prop);
        el.inlineStyles.set(key, propVal);
        this.applyPropertyOrStyle(el, key, propVal);
      }
    }
  }

  private resetSingleStyleProp(el: NsAngularNode, key: string): void {
    if (el.id === NODE_ID_NULL || el.destroyed) return;
    switch (key) {
      case 'width':
        setStyleF32(this.kernel, el.id, StyleProp.WIDTH, 0, StyleUnit.AUTO);
        break;
      case 'height':
        setStyleF32(this.kernel, el.id, StyleProp.HEIGHT, 0, StyleUnit.AUTO);
        break;
      case 'minWidth':
        setStyleF32(this.kernel, el.id, StyleProp.MIN_WIDTH, 0, StyleUnit.AUTO);
        break;
      case 'minHeight':
        setStyleF32(this.kernel, el.id, StyleProp.MIN_HEIGHT, 0, StyleUnit.AUTO);
        break;
      case 'maxWidth':
        setStyleF32(this.kernel, el.id, StyleProp.MAX_WIDTH, 0, StyleUnit.AUTO);
        break;
      case 'maxHeight':
        setStyleF32(this.kernel, el.id, StyleProp.MAX_HEIGHT, 0, StyleUnit.AUTO);
        break;
      case 'flexGrow':
        setStyleF32(this.kernel, el.id, StyleProp.FLEX_GROW, 0);
        break;
      case 'flexShrink':
        setStyleF32(this.kernel, el.id, StyleProp.FLEX_SHRINK, 1);
        break;
      case 'flexBasis':
        setStyleF32(this.kernel, el.id, StyleProp.FLEX_BASIS, 0, StyleUnit.AUTO);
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
      case 'display':
        setStyleI32(this.kernel, el.id, StyleProp.DISPLAY, DisplayMode.FLEX);
        break;
      case 'borderWidth':
        setWidgetProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_WIDTH, f32ToU32(0));
        break;
      case 'borderRadius':
      case 'cornerRadius':
        setWidgetProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_RADIUS, f32ToU32(0));
        break;
    }
  }

  private materializeTextNode(node: NsAngularNode): void {
    if (node.id !== NODE_ID_NULL || node.destroyed) return;
    const id = createNode(this.kernel, WidgetOpcode.TEXT);
    node.id = id;
    this.nodesById.set(id, node);
    setWidgetStringProp(this.kernel, id, WidgetOpcode.TEXT, 1, node.value);
  }

  private syncTextElementContent(textParent: NsAngularNode): void {
    if (textParent.id === NODE_ID_NULL || textParent.destroyed) return;
    let combined = '';
    for (const child of textParent.children) {
      if (child.kind === 'text') {
        combined += child.value;
      }
    }
    textParent.value = combined;
    setWidgetStringProp(this.kernel, textParent.id, textParent.opcode, 1, combined);
  }

  private syncClickableState(node: NsAngularNode): void {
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

  private detachLocal(node: NsAngularNode): void {
    if (!node.parent) return;
    const prevParent = node.parent;
    const idx = prevParent.children.indexOf(node);
    if (idx !== -1) prevParent.children.splice(idx, 1);
    if (node.kind === 'text' && isTextAggregatingOpcode(prevParent.opcode)) {
      this.syncTextElementContent(prevParent);
    }
  }

  private findNextRealAnchorId(parent: NsAngularNode, startIdx: number): NodeId {
    for (let i = startIdx; i < parent.children.length; i++) {
      const c = parent.children[i];
      if (c && c.id !== NODE_ID_NULL) return c.id;
    }
    return NODE_ID_NULL;
  }

  private forwardHeadlessGridTemplate(nodeId: NodeId, template: string): void {
    if (this.kernel.backend instanceof JsKernelBackend) {
      const layout = this.kernel.backend.getLayoutEngine() as
        | { setGridTemplateColumns?: (id: NodeId, tpl: string) => void }
        | null;
      layout?.setGridTemplateColumns?.(nodeId, template);
    }
  }

  private applyPropertyOrStyle(el: NsAngularNode, key: string, value: unknown): void {
    if (el.id === NODE_ID_NULL || el.destroyed) return;
    const norm = normalizeStyleKey(key);

    switch (norm) {
      case 'style': {
        if (typeof value === 'string') {
          this.applyInlineStyleString(el, value);
        }
        return;
      }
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
          setStyleF32(this.kernel, el.id, prop, d.value, d.unit);
        }
        return;
      }
      case 'flex': {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) setStyleF32(this.kernel, el.id, StyleProp.FLEX_GROW, n);
        return;
      }
      case 'flexGrow': {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) setStyleF32(this.kernel, el.id, StyleProp.FLEX_GROW, n);
        return;
      }
      case 'flexShrink': {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) setStyleF32(this.kernel, el.id, StyleProp.FLEX_SHRINK, n);
        return;
      }
      case 'gap': {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) setStyleF32(this.kernel, el.id, StyleProp.GAP, n);
        return;
      }
      case 'rowGap': {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) setStyleF32(this.kernel, el.id, StyleProp.ROW_GAP, n);
        return;
      }
      case 'columnGap': {
        const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
        if (Number.isFinite(n)) setStyleF32(this.kernel, el.id, StyleProp.COLUMN_GAP, n);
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
      case 'orientation': {
        applyLegacyOrientation(this.kernel, el.id, el.opcode, value);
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
          setStyleEdgesF32(this.kernel, el.id, StyleProp.INSET, n, edge);
        }
        return;
      }
      case 'dock': {
        const d = String(value ?? '').trim().toLowerCase();
        if (d === 'left') setStyleI32(this.kernel, el.id, StyleProp.ALIGN_SELF, AlignSelf.FLEX_START);
        else if (d === 'right') setStyleI32(this.kernel, el.id, StyleProp.ALIGN_SELF, AlignSelf.FLEX_END);
        return;
      }
      case 'horizontalAlignment': {
        const a = String(value ?? '').trim().toLowerCase();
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
        const a = String(value ?? '').trim().toLowerCase();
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
        let gp = this.gridPlacements.get(el);
        if (!gp) {
          gp = {};
          this.gridPlacements.set(el, gp);
        }
        if (norm === 'row') gp.row = value;
        else gp.rowSpan = value;
        const placement = formatLegacyGridPlacement(gp.row, gp.rowSpan);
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
        let gp = this.gridPlacements.get(el);
        if (!gp) {
          gp = {};
          this.gridPlacements.set(el, gp);
        }
        if (norm === 'col' || norm === 'column') gp.col = value;
        else gp.colSpan = value;
        const placement = formatLegacyGridPlacement(gp.col, gp.colSpan);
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
      case 'gridTemplateColumns': {
        const str = String(value ?? '').trim();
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
      case 'gridTemplateRows': {
        const str = String(value ?? '').trim();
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
      case 'gridColumn': {
        const str = String(value ?? '').trim();
        if (str) {
          setWidgetStringProp(
            this.kernel,
            el.id,
            WidgetOpcode.VIEW,
            MASON_VIEW_STYLE_PROPS.GRID_COLUMN,
            str,
          );
        }
        return;
      }
      case 'gridRow': {
        const str = String(value ?? '').trim();
        if (str) {
          setWidgetStringProp(
            this.kernel,
            el.id,
            WidgetOpcode.VIEW,
            MASON_VIEW_STYLE_PROPS.GRID_ROW,
            str,
          );
        }
        return;
      }
      case 'gridAutoFlow': {
        const str = String(value ?? '').trim();
        if (str) {
          setWidgetStringProp(
            this.kernel,
            el.id,
            WidgetOpcode.VIEW,
            MASON_VIEW_STYLE_PROPS.GRID_AUTO_FLOW,
            str,
          );
        }
        return;
      }
      case 'gridAutoRows': {
        const str = String(value ?? '').trim();
        if (str) {
          setWidgetStringProp(
            this.kernel,
            el.id,
            WidgetOpcode.VIEW,
            MASON_VIEW_STYLE_PROPS.GRID_AUTO_ROWS,
            str,
          );
        }
        return;
      }
      case 'gridAutoColumns': {
        const str = String(value ?? '').trim();
        if (str) {
          setWidgetStringProp(
            this.kernel,
            el.id,
            WidgetOpcode.VIEW,
            MASON_VIEW_STYLE_PROPS.GRID_AUTO_COLUMNS,
            str,
          );
        }
        return;
      }
      case 'boxShadow': {
        const str = String(value ?? '').trim();
        if (str) {
          setWidgetStringProp(
            this.kernel,
            el.id,
            WidgetOpcode.VIEW,
            MASON_VIEW_STYLE_PROPS.BOX_SHADOW,
            str,
          );
        }
        return;
      }
      case 'overflow': {
        const str = String(value ?? '').trim().toLowerCase();
        if (str) {
          setWidgetStringProp(
            this.kernel,
            el.id,
            WidgetOpcode.VIEW,
            MASON_VIEW_STYLE_PROPS.OVERFLOW_X,
            str,
          );
          setWidgetStringProp(
            this.kernel,
            el.id,
            WidgetOpcode.VIEW,
            MASON_VIEW_STYLE_PROPS.OVERFLOW_Y,
            str,
          );
          if (str === 'hidden' || str === 'clip') setHostClip(this.kernel, el.id, true);
        }
        return;
      }
      case 'overflowX': {
        const str = String(value ?? '').trim().toLowerCase();
        if (str) {
          setWidgetStringProp(
            this.kernel,
            el.id,
            WidgetOpcode.VIEW,
            MASON_VIEW_STYLE_PROPS.OVERFLOW_X,
            str,
          );
        }
        return;
      }
      case 'overflowY': {
        const str = String(value ?? '').trim().toLowerCase();
        if (str) {
          setWidgetStringProp(
            this.kernel,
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
            setStyleEdgesF32(this.kernel, el.id, StyleProp.PADDING, e.amount, e.edge);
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
          setStyleEdgesF32(this.kernel, el.id, StyleProp.PADDING, n, edge);
        }
        return;
      }
      case 'margin': {
        const edges = parseEdgeShorthand(value);
        if (edges) {
          for (const e of edges) {
            setStyleEdgesF32(this.kernel, el.id, StyleProp.MARGIN, e.amount, e.edge);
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
          setStyleEdgesF32(this.kernel, el.id, StyleProp.MARGIN, n, edge);
        }
        return;
      }
      case 'backgroundColor':
      case 'background': {
        const rgba = parseRgba(value);
        if (rgba !== null) {
          setHostBgColor(this.kernel, el.id, rgba);
        } else if (typeof value === 'string' && value.trim().length > 0) {
          // Support CSS gradients / complex backgrounds via MasonKit universal string prop 105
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
        setHostClip(this.kernel, el.id, Boolean(value));
        return;
      case 'text':
      case 'textContent': {
        el.value = String(value ?? '');
        if (el.opcode === WidgetOpcode.INPUT) {
          setWidgetStringProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.TEXT, el.value);
        } else {
          const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
          setWidgetStringProp(this.kernel, el.id, textOp, 1, el.value);
        }
        return;
      }
      case 'value': {
        if (el.opcode === WidgetOpcode.INPUT) {
          el.value = String(value ?? '');
          setWidgetStringProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.TEXT, el.value);
        } else if (el.opcode === WidgetOpcode.SLIDER) {
          const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
          if (Number.isFinite(n)) {
            setWidgetProp(this.kernel, el.id, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.VALUE, f32ToU32(n));
          }
        }
        return;
      }
      case 'hint':
      case 'placeholder': {
        setWidgetStringProp(
          this.kernel,
          el.id,
          WidgetOpcode.INPUT,
          INPUT_WIDGET_PROPS.HINT,
          String(value ?? ''),
        );
        return;
      }
      case 'keyboardType': {
        const k =
          typeof value === 'number'
            ? value
            : (KEYBOARD_TYPE_MAP[String(value ?? '').trim().toLowerCase()] ?? 0);
        setWidgetProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.KEYBOARD_TYPE, (k | 0) >>> 0);
        return;
      }
      case 'secure': {
        setWidgetProp(
          this.kernel,
          el.id,
          WidgetOpcode.INPUT,
          INPUT_WIDGET_PROPS.SECURE,
          parseBoolAttr(value) ? 1 : 0,
        );
        return;
      }
      case 'editable': {
        setWidgetProp(
          this.kernel,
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
          setWidgetProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.MAX_LENGTH, Math.max(0, n) >>> 0);
        }
        return;
      }
      case 'focus': {
        setWidgetProp(
          this.kernel,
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
          setWidgetProp(this.kernel, el.id, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.HINT_COLOR, rgba);
        }
        return;
      }
      case 'checked': {
        setWidgetProp(
          this.kernel,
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
          setWidgetProp(this.kernel, el.id, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.OFF_COLOR, rgba);
        }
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
          typeof value === 'number'
            ? value
            : TEXT_ALIGN[String(value).trim().toLowerCase()];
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
        const isBold =
          value === true ||
          value === 1 ||
          value === '' ||
          String(value).trim().toLowerCase() === 'true' ||
          String(value).trim() === '1';
        const textOp = el.opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        setWidgetProp(this.kernel, el.id, textOp, 6, isBold ? 1 : 0);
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
        setWidgetStringProp(this.kernel, el.id, WidgetOpcode.IMAGE, 1, String(value ?? ''));
        return;
      case 'stretch':
      case 'objectFit': {
        const raw = String(value).trim();
        const stretch =
          typeof value === 'number'
            ? value
            : (IMAGE_STRETCH[raw] ?? IMAGE_STRETCH[raw.toLowerCase()]);
        if (stretch !== undefined) {
          setWidgetProp(this.kernel, el.id, WidgetOpcode.IMAGE, 2, (stretch | 0) >>> 0);
        }
        return;
      }
      case 'tintColor': {
        const rgba = parseRgba(value);
        if (rgba !== null) {
          setWidgetProp(this.kernel, el.id, WidgetOpcode.IMAGE, 3, rgba);
        }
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
          const parts = value.trim().split(/\s+/);
          for (const part of parts) {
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
      case 'onTap':
      case 'onClick':
      case 'tap': {
        const prev = this.onTapPropUnlisten.get(el.id);
        if (prev) {
          prev();
          this.onTapPropUnlisten.delete(el.id);
        }
        if (typeof value === 'function') {
          const unlisten = this.listen(el, 'tap', value as (event: unknown) => boolean | void);
          this.onTapPropUnlisten.set(el.id, unlisten);
        }
        return;
      }
      case 'accessible':
      case 'accessibilityEnabled': {
        setHostA11yI32(this.kernel, el.id, A11yProp.ENABLED, parseBoolAttr(value) ? 1 : 0);
        return;
      }
      case 'accessibilityHidden':
      case 'ariaHidden': {
        setHostA11yI32(this.kernel, el.id, A11yProp.HIDDEN, parseBoolAttr(value) ? 1 : 0);
        return;
      }
      case 'accessibilityRole':
      case 'role': {
        const role =
          typeof value === 'number'
            ? value
            : (A11Y_ROLE_MAP[String(value ?? '').trim().toLowerCase()] ?? A11yRole.NONE);
        setHostA11yI32(this.kernel, el.id, A11yProp.ROLE, role);
        return;
      }
      case 'accessibilityState': {
        const state =
          typeof value === 'number'
            ? value
            : (A11Y_STATE_MAP[String(value ?? '').trim().toLowerCase()] ?? A11yState.NORMAL);
        setHostA11yI32(this.kernel, el.id, A11yProp.STATE, state);
        return;
      }
      case 'accessibilityLiveRegion':
      case 'ariaLive': {
        const live =
          typeof value === 'number'
            ? value
            : (A11Y_LIVE_MAP[String(value ?? '').trim().toLowerCase()] ?? A11yLiveRegion.NONE);
        setHostA11yI32(this.kernel, el.id, A11yProp.LIVE_REGION, live);
        return;
      }
      case 'accessibilityHeading': {
        setHostA11yI32(this.kernel, el.id, A11yProp.HEADING, parseBoolAttr(value) ? 1 : 0);
        return;
      }
      case 'accessibilityLabel':
      case 'ariaLabel': {
        setHostA11yStr(this.kernel, el.id, A11yProp.LABEL, String(value ?? ''));
        return;
      }
      case 'accessibilityHint': {
        setHostA11yStr(this.kernel, el.id, A11yProp.HINT, String(value ?? ''));
        return;
      }
      case 'accessibilityValue': {
        setHostA11yStr(this.kernel, el.id, A11yProp.VALUE, String(value ?? ''));
        return;
      }
      case 'accessibilityIdentifier':
      case 'testId':
      case 'testID': {
        setHostA11yStr(this.kernel, el.id, A11yProp.IDENTIFIER, String(value ?? ''));
        return;
      }
    }
  }
}

/**
 * Lightweight component-scoped `Renderer2` delegating all operations to the shared
 * `NsAngularRenderer` while attaching the component's compiled CSS stylesheet to
 * every element it creates.
 */
class ScopedNsAngularRenderer implements Renderer2 {
  readonly data: Record<string, unknown> = Object.create(null);

  constructor(
    private readonly delegate: NsAngularRenderer,
    private readonly sheet: CompiledStylesheet,
  ) {}

  destroy(): void {
    this.delegate.destroy();
  }

  createElement(name: string, namespace?: string | null): NsAngularNode {
    return this.delegate.createElement(name, namespace, this.sheet);
  }

  createComment(value: string): NsAngularNode {
    return this.delegate.createComment(value);
  }

  createText(value: string): NsAngularNode {
    return this.delegate.createText(value);
  }

  destroyNode = (node: NsAngularNode | null): void => {
    this.delegate.destroyNode(node);
  };

  appendChild(parent: NsAngularNode, newChild: NsAngularNode): void {
    this.delegate.appendChild(parent, newChild);
  }

  insertBefore(
    parent: NsAngularNode,
    newChild: NsAngularNode,
    refChild: NsAngularNode | null,
    isMove?: boolean,
  ): void {
    this.delegate.insertBefore(parent, newChild, refChild, isMove);
  }

  removeChild(
    parent: NsAngularNode | null,
    oldChild: NsAngularNode,
    isHostElement?: boolean,
    requireSynchronousElementRemoval?: boolean,
  ): void {
    this.delegate.removeChild(parent, oldChild, isHostElement, requireSynchronousElementRemoval);
  }

  selectRootElement(
    selectorOrNode: string | NsAngularNode,
    preserveContent?: boolean,
  ): NsAngularNode {
    return this.delegate.selectRootElement(selectorOrNode, preserveContent);
  }

  parentNode(node: NsAngularNode): NsAngularNode | null {
    return this.delegate.parentNode(node);
  }

  nextSibling(node: NsAngularNode): NsAngularNode | null {
    return this.delegate.nextSibling(node);
  }

  setAttribute(el: NsAngularNode, name: string, value: string, namespace?: string | null): void {
    this.delegate.setAttribute(el, name, value, namespace);
  }

  removeAttribute(el: NsAngularNode, name: string, namespace?: string | null): void {
    this.delegate.removeAttribute(el, name, namespace);
  }

  addClass(el: NsAngularNode, name: string): void {
    this.delegate.addClass(el, name);
  }

  removeClass(el: NsAngularNode, name: string): void {
    this.delegate.removeClass(el, name);
  }

  setStyle(el: NsAngularNode, style: string, value: unknown, flags?: RendererStyleFlags2): void {
    this.delegate.setStyle(el, style, value, flags);
  }

  removeStyle(el: NsAngularNode, style: string, flags?: RendererStyleFlags2): void {
    this.delegate.removeStyle(el, style, flags);
  }

  setProperty(el: NsAngularNode, name: string, value: unknown): void {
    this.delegate.setProperty(el, name, value);
  }

  setValue(node: NsAngularNode, value: string): void {
    this.delegate.setValue(node, value);
  }

  listen(
    target: 'window' | 'document' | 'body' | NsAngularNode,
    eventName: string,
    callback: (event: unknown) => boolean | void,
    options?: ListenerOptions,
  ): () => void {
    return this.delegate.listen(target, eventName, callback, options);
  }
}

/**
 * Angular `RendererFactory2`-compatible factory creating `NsAngularRenderer`
 * instances and flushing queued SAB mutations in a single call at the end of
 * Angular change detection (`end()`).
 */
export class NsAngularRendererFactory implements RendererFactory2 {
  private readonly defaultRenderer: NsAngularRenderer;
  private readonly kernel: Kernel;
  private readonly onAfterFlush?: ((drained: number) => void) | undefined;
  private readonly compiledStylesById = new Map<string, CompiledStylesheet>();
  private readonly scopedRenderersById = new Map<string, ScopedNsAngularRenderer>();
  private rootId: NodeId | null = null;
  private viewport: { width: number; height: number } | null = null;
  private _lastFlushed = 0;
  private _totalFlushed = 0;
  private _endCount = 0;
  private _lastFlushMs = 0;

  constructor(kernel: Kernel, options: NsAngularRendererOptions = {}) {
    this.kernel = kernel;
    this.onAfterFlush = options.onAfterFlush;
    this.defaultRenderer = new NsAngularRenderer(kernel, options);
  }

  get lastFlushed(): number {
    return this._lastFlushed;
  }

  get totalFlushed(): number {
    return this._totalFlushed;
  }

  get endCount(): number {
    return this._endCount;
  }

  /** Wall-clock duration in milliseconds of the most recent `flush()` call. */
  get lastFlushMs(): number {
    return this._lastFlushMs;
  }

  /** Wall-clock duration in microseconds of the most recent `flush()` call. */
  get lastFlushUs(): number {
    return Math.round(this._lastFlushMs * 1000);
  }

  setViewport(rootId: NodeId, width: number, height: number): void {
    this.rootId = rootId;
    this.viewport = { width, height };
  }

  createRenderer(
    hostElement: NsAngularNode | null,
    type: RendererType2 | null,
  ): NsAngularRenderer {
    if (!type || !type.styles || type.styles.length === 0) {
      return this.defaultRenderer;
    }

    let sheet = this.compiledStylesById.get(type.id);
    if (!sheet) {
      sheet = compileStylesheet(type.styles);
      this.compiledStylesById.set(type.id, sheet);
    }

    if (hostElement && isNsAngularNode(hostElement)) {
      this.defaultRenderer.attachComponentStylesheet(hostElement, sheet);
    }

    let scoped = this.scopedRenderersById.get(type.id);
    if (!scoped) {
      scoped = new ScopedNsAngularRenderer(this.defaultRenderer, sheet);
      this.scopedRenderersById.set(type.id, scoped);
    }
    return scoped as unknown as NsAngularRenderer;
  }

  begin(): void {
    // No-op: mutations stream lock-free into the SAB ring during change detection.
  }

  end(): number {
    if (this.rootId !== null && this.viewport !== null) {
      computeLayout(this.kernel, this.rootId, this.viewport.width, this.viewport.height);
    }
    const t0 = nowMs();
    const drained = flush(this.kernel);
    this._lastFlushMs = Math.max(0, nowMs() - t0);
    this.defaultRenderer.flushClickableChanges();
    this._lastFlushed = drained;
    this._totalFlushed += drained;
    this._endCount++;
    this.onAfterFlush?.(drained);
    return drained;
  }
}
