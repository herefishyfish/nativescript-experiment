import type { ListenerOptions, Renderer2, RendererStyleFlags2 } from '@angular/core';
import {
  MASON_VIEW_STYLE_PROPS, applyEnabledFlag, applyPropToKernel, findNextRealAnchorId,
  flushClickableChanges, forwardHeadlessGridTemplate, getGlobalStylesheets, hasGlobalDescendantRules,
  isTextAggregatingOpcode, matchElementStyles, normalizeStyleKey, parseBool, parseInlineStyle,
  resetSingleStyleProp, syncClickableState, type CompiledStylesheet,
} from '@ns-experiment/host';
import {
  DisplayMode, FlexDirection, NODE_ID_NULL, PositionType, StyleProp, WidgetOpcode,
  appendChild, computeLayout, createNode, destroyNode, encodeCreateNodeFlags, flush,
  insertBefore, removeChild, resolveLayoutBackendId, setDefaultLayoutBackend, setRoot,
  setStyleI32, setWidgetStringProp, type Kernel, type LayoutBackendSpec, type NodeId,
} from '@ns-experiment/kernel';
import {
  LegacyLayoutKind, applyLegacyContainerDefaults, convertLegacyGridTracks,
  formatLegacyGridPlacement,
} from './legacy.js';
import { DEFAULT_TAG_OPCODES, getRegisteredElementOpcode } from './registry.js';

export { NsAngularRendererFactory, NsNativeSanitizer } from './renderer-factory.js';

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
  backend?: LayoutBackendSpec | undefined;
  customTags?: Readonly<Record<string, number>> | undefined;
  onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined;
  onAfterFlush?: ((drained: number) => void) | undefined;
}

const VIRTUAL_TAGS = new Set<string>(['router-outlet']);
const EVENT_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  tap: 'click',
  click: 'tap',
  textChange: 'input',
  input: 'textChange',
});

function createNodeRecord(
  id: NodeId,
  opcode: number,
  tag: string,
  kind: 'element' | 'text' | 'comment',
  value = '',
  componentStylesheet: CompiledStylesheet | null = null,
  backendId?: number,
): NsAngularNode {
  return {
    id, opcode, tag, kind,
    ...(backendId !== undefined ? { backendId } : {}),
    parent: null, children: [], attributes: new Map(), classes: new Set(),
    listeners: new Map(), inlineStyles: new Map(), appliedClassStyles: new Map(),
    componentStylesheet, isComponentHost: false, value, destroyed: false,
  };
}

export function isNsAngularNode(value: unknown): value is NsAngularNode {
  return (
    typeof value === 'object' && value !== null &&
    'id' in value && 'opcode' in value && 'children' in value && 'listeners' in value
  );
}

/** Angular `Renderer2`-compatible host renderer over `@ns-experiment/kernel` SAB intrinsics. */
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
  private readonly disabledNodes = new WeakSet<NsAngularNode>();
  private readonly gridPlacements = new WeakMap<
    NsAngularNode,
    { row?: unknown; rowSpan?: unknown; col?: unknown; colSpan?: unknown }
  >();
  private rootHostNode: NsAngularNode | null = null;

  constructor(kernel: Kernel, options: NsAngularRendererOptions = {}) {
    this.kernel = kernel;
    if (options.backend !== undefined) setDefaultLayoutBackend(options.backend);
    this.customTagMap = { ...(options.customTags ?? {}) };
    this.onNodeClickableChange = options.onNodeClickableChange;
  }

  setRootHostNode(node: NsAngularNode | null): void { this.rootHostNode = node; }
  destroy(): void {}
  getNodeById(nodeId: NodeId): NsAngularNode | undefined { return this.nodesById.get(nodeId); }
  getActiveNodeCount(): number { return this.nodesById.size; }

  flushClickableChanges(): void {
    flushClickableChanges(this.pendingClickable, this.nodesById, this.onNodeClickableChange);
  }

  private resolveTagOpcode(name: string): number {
    const lower = name.toLowerCase();
    return (
      this.customTagMap[name] ??
      this.customTagMap[lower] ??
      getRegisteredElementOpcode(name) ??
      DEFAULT_TAG_OPCODES[name] ??
      DEFAULT_TAG_OPCODES[lower] ??
      WidgetOpcode.VIEW
    );
  }

  createElement(
    name: string,
    _namespace?: string | null,
    componentSheet: CompiledStylesheet | null = null,
    backend?: LayoutBackendSpec,
  ): NsAngularNode {
    if (VIRTUAL_TAGS.has(name.toLowerCase())) {
      return createNodeRecord(NODE_ID_NULL, 0, name, 'element', '', componentSheet, 0);
    }
    const opcode = this.resolveTagOpcode(name);
    const backendId = backend !== undefined ? resolveLayoutBackendId(backend) : 0;
    const id = createNode(this.kernel, opcode, backendId !== 0 ? encodeCreateNodeFlags(backendId) : 0);
    const node = createNodeRecord(id, opcode, name, 'element', '', componentSheet, backendId);
    this.nodesById.set(id, node);

    if (applyLegacyContainerDefaults(this.kernel, id, name) === LegacyLayoutKind.ABSOLUTE) {
      this.absoluteLayoutNodes.add(node);
    }
    if (opcode === WidgetOpcode.SCROLL) {
      setStyleI32(this.kernel, id, StyleProp.DISPLAY, DisplayMode.FLEX);
      setStyleI32(this.kernel, id, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
      setWidgetStringProp(this.kernel, id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'hidden');
      setWidgetStringProp(this.kernel, id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'scroll');
    }
    if (componentSheet || getGlobalStylesheets().length > 0) this.syncElementStyles(node);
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

    if (parent && parent.id !== NODE_ID_NULL) removeChild(this.kernel, parent.id, oldId);
    this.nodesById.delete(oldId);
    this.activeClickable.delete(oldId);
    this.pendingClickable.delete(oldId);
    destroyNode(this.kernel, oldId);

    const newId = createNode(this.kernel, el.opcode, nextBackendId !== 0 ? encodeCreateNodeFlags(nextBackendId) : 0);
    el.id = newId;
    el.backendId = nextBackendId;
    this.nodesById.set(newId, el);

    if (applyLegacyContainerDefaults(this.kernel, newId, el.tag) === LegacyLayoutKind.ABSOLUTE) {
      this.absoluteLayoutNodes.add(el);
    }
    el.appliedClassStyles.clear();
    if (el.componentStylesheet || getGlobalStylesheets().length > 0) this.syncElementStyles(el);
    for (const [k, v] of el.attributes) {
      if (k !== 'backend' && k !== 'class' && k !== 'style') this.applyPropertyOrStyle(el, k, v);
    }
    for (const [k, v] of el.inlineStyles) this.applyPropertyOrStyle(el, k, v);
    if (isTextAggregatingOpcode(el.opcode) && el.value) {
      setWidgetStringProp(this.kernel, newId, el.opcode, 1, el.value);
    }
    if (wasClickable) {
      this.activeClickable.add(newId);
      this.pendingClickable.set(newId, true);
    }
    for (const child of el.children) {
      if (child.id !== NODE_ID_NULL) appendChild(this.kernel, newId, child.id);
    }
    if (parent && parent.id !== NODE_ID_NULL) {
      const anchorId = siblingIdx !== -1 ? findNextRealAnchorId(parent.children, siblingIdx + 1) : NODE_ID_NULL;
      if (anchorId !== NODE_ID_NULL) insertBefore(this.kernel, parent.id, newId, anchorId);
      else appendChild(this.kernel, parent.id, newId);
    }
  }

  attachComponentStylesheet(host: NsAngularNode, sheet: CompiledStylesheet): void {
    host.componentStylesheet = sheet;
    host.isComponentHost = true;
    this.syncElementStyles(host);
  }

  createText(value: string): NsAngularNode {
    return createNodeRecord(NODE_ID_NULL, WidgetOpcode.TEXT, '#text', 'text', value);
  }
  createTextNode(value: string): NsAngularNode { return this.createText(value); }
  createComment(value: string): NsAngularNode {
    return createNodeRecord(NODE_ID_NULL, 0, '#comment', 'comment', value);
  }

  selectRootElement(selectorOrNode: string | NsAngularNode, preserveContent = false): NsAngularNode {
    const target = isNsAngularNode(selectorOrNode)
      ? selectorOrNode
      : this.rootHostNode && !this.rootHostNode.destroyed
        ? this.rootHostNode
        : null;
    if (target) {
      if (!preserveContent && target.children.length > 0) {
        for (const child of [...target.children]) this.removeChild(target, child);
      }
      return target;
    }
    return this.createElement(typeof selectorOrNode === 'string' && selectorOrNode ? selectorOrNode : 'view');
  }

  destroyNode = (node: NsAngularNode | null): void => {
    if (!node || !isNsAngularNode(node) || node.destroyed) return;
    for (const child of [...node.children]) this.destroyNode(child);
    const parent = node.parent;
    if (parent) {
      const idx = parent.children.indexOf(node);
      if (idx !== -1) parent.children.splice(idx, 1);
      if (parent.id !== NODE_ID_NULL && node.id !== NODE_ID_NULL) removeChild(this.kernel, parent.id, node.id);
      else if (node.kind === 'text' && isTextAggregatingOpcode(parent.opcode)) this.syncTextElementContent(parent);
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

  private mountChildIntoKernel(parent: NsAngularNode, newChild: NsAngularNode, anchorIdx: number | null): void {
    if (newChild.kind === 'text') {
      if (isTextAggregatingOpcode(parent.opcode)) {
        this.syncTextElementContent(parent);
        return;
      }
      if (newChild.id === NODE_ID_NULL && newChild.value.trim().length === 0) return;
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
      const anchorId = anchorIdx !== null ? findNextRealAnchorId(parent.children, anchorIdx) : NODE_ID_NULL;
      if (anchorId !== NODE_ID_NULL) insertBefore(this.kernel, parent.id, newChild.id, anchorId);
      else appendChild(this.kernel, parent.id, newChild.id);
    }
    if (newChild.kind === 'element' && this.hasAnyDescendantRules(newChild)) this.syncSubtreeStyles(newChild);
  }

  appendChild(parent: NsAngularNode, newChild: NsAngularNode): void {
    this.detachLocal(newChild);
    newChild.parent = parent;
    parent.children.push(newChild);
    this.mountChildIntoKernel(parent, newChild, null);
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
    if (idx !== -1) parent.children.splice(idx, 0, newChild);
    else parent.children.push(newChild);
    this.mountChildIntoKernel(parent, newChild, (idx !== -1 ? idx : parent.children.length - 1) + 1);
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

  parentNode(node: NsAngularNode): NsAngularNode | null { return node.parent; }
  nextSibling(node: NsAngularNode): NsAngularNode | null {
    if (!node.parent) return null;
    const idx = node.parent.children.indexOf(node);
    return idx !== -1 ? (node.parent.children[idx + 1] ?? null) : null;
  }

  private refreshClassStyles(el: NsAngularNode): void {
    this.syncElementStyles(el);
    if (this.hasAnyDescendantRules(el)) {
      for (const child of el.children) {
        if (child.kind === 'element') this.syncSubtreeStyles(child);
      }
    }
  }

  setAttribute(el: NsAngularNode, name: string, value: string, _namespace?: string | null): void {
    el.attributes.set(name, value);
    if (name === 'backend') { this.rebindElementBackend(el, value as LayoutBackendSpec); return; }
    if (name === 'class') {
      el.classes.clear();
      for (const token of value.split(/\s+/)) if (token) el.classes.add(token);
      this.refreshClassStyles(el);
      return;
    }
    if (name === 'style') { this.applyInlineStyleString(el, value); return; }
    this.applyPropertyOrStyle(el, name, value);
  }

  removeAttribute(el: NsAngularNode, name: string, _namespace?: string | null): void {
    el.attributes.delete(name);
    if (name === 'class') { el.classes.clear(); this.refreshClassStyles(el); return; }
    if (name === 'bold') this.applyPropertyOrStyle(el, 'bold', false);
  }

  addClass(el: NsAngularNode, name: string): void {
    if (!name || el.classes.has(name)) return;
    el.classes.add(name);
    this.refreshClassStyles(el);
  }

  removeClass(el: NsAngularNode, name: string): void {
    if (!name || !el.classes.has(name)) return;
    el.classes.delete(name);
    this.refreshClassStyles(el);
  }

  setStyle(el: NsAngularNode, style: string, value: unknown, _flags?: RendererStyleFlags2): void {
    if (value === null || value === undefined || value === '') { this.removeStyle(el, style); return; }
    if (el.kind === 'text' && el.id === NODE_ID_NULL) this.materializeTextNode(el);
    const key = normalizeStyleKey(style);
    el.inlineStyles.set(key, value);
    this.applyPropertyOrStyle(el, key, value);
  }

  removeStyle(el: NsAngularNode, style: string, _flags?: RendererStyleFlags2): void {
    if (el.id === NODE_ID_NULL || el.destroyed) return;
    const key = normalizeStyleKey(style);
    el.inlineStyles.delete(key);
    const classFallback = el.appliedClassStyles.get(key);
    if (classFallback !== undefined) { this.applyPropertyOrStyle(el, key, classFallback); return; }
    resetSingleStyleProp(this.kernel, el.id, el.opcode, key);
  }

  setProperty(el: NsAngularNode, name: string, value: unknown): void {
    if (el.kind === 'text' && el.id === NODE_ID_NULL) this.materializeTextNode(el);
    if (name === 'backend') {
      el.attributes.set('backend', String(value ?? ''));
      this.rebindElementBackend(el, value as LayoutBackendSpec);
      return;
    }
    if (name === 'className' && typeof value === 'string') { this.setAttribute(el, 'class', value); return; }
    this.applyPropertyOrStyle(el, name, value);
  }

  setProp(el: NsAngularNode, name: string, value: unknown): void { this.setProperty(el, name, value); }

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
        const anchorId = idx !== -1 ? findNextRealAnchorId(node.parent.children, idx + 1) : NODE_ID_NULL;
        if (anchorId !== NODE_ID_NULL) insertBefore(this.kernel, node.parent.id, node.id, anchorId);
        else appendChild(this.kernel, node.parent.id, node.id);
      }
      return;
    }
    if (node.id !== NODE_ID_NULL) setWidgetStringProp(this.kernel, node.id, WidgetOpcode.TEXT, 1, value);
  }

  listen(
    target: 'window' | 'document' | 'body' | NsAngularNode,
    eventName: string,
    callback: (event: unknown) => boolean | void,
    _options?: ListenerOptions,
  ): () => void {
    if (!isNsAngularNode(target)) return () => {};
    let bucket = target.listeners.get(eventName);
    if (!bucket) { bucket = new Set(); target.listeners.set(eventName, bucket); }
    bucket.add(callback);
    if (eventName === 'tap' || eventName === 'click') this.syncNodeClickable(target);
    return () => {
      bucket?.delete(callback);
      if (eventName === 'tap' || eventName === 'click') this.syncNodeClickable(target);
    };
  }

  dispatchEvent(target: NsAngularNode, eventName: string, event: unknown): void {
    if ((eventName === 'tap' || eventName === 'click') && this.disabledNodes.has(target)) return;
    const primary = target.listeners.get(eventName);
    if (primary) for (const cb of [...primary]) cb(event);
    const alias = EVENT_ALIASES[eventName];
    const fallback = alias ? target.listeners.get(alias) : undefined;
    if (fallback) for (const cb of [...fallback]) cb(event);
  }

  dispatchNodeEvent(
    nodeId: NodeId,
    eventName: string,
    event: unknown = { nodeId, eventName },
  ): boolean {
    const node = this.nodesById.get(nodeId);
    if (!node || node.destroyed) return false;
    if ((eventName === 'tap' || eventName === 'click') && this.disabledNodes.has(node)) return false;
    const primary = node.listeners.get(eventName);
    const alias = EVENT_ALIASES[eventName];
    const fallback = alias ? node.listeners.get(alias) : undefined;
    if ((!primary || primary.size === 0) && (!fallback || fallback.size === 0)) return false;
    this.dispatchEvent(node, eventName, event);
    return true;
  }

  mount(root: NsAngularNode, viewport?: { width: number; height: number }): number {
    setRoot(this.kernel, root.id);
    if (viewport) computeLayout(this.kernel, root.id, viewport.width, viewport.height);
    return flush(this.kernel);
  }

  flush(): number { return flush(this.kernel); }

  private hasAnyDescendantRules(el: NsAngularNode): boolean {
    return Boolean(el.componentStylesheet?.hasDescendantRules) || hasGlobalDescendantRules();
  }

  private syncSubtreeStyles(el: NsAngularNode): void {
    if (el.kind === 'element') this.syncElementStyles(el);
    for (const child of el.children) if (child.kind === 'element') this.syncSubtreeStyles(child);
  }

  private syncElementStyles(el: NsAngularNode): void {
    if (el.id === NODE_ID_NULL || el.destroyed) return;
    if (!el.componentStylesheet && getGlobalStylesheets().length === 0) return;

    const rawMatched = matchElementStyles(el, el.componentStylesheet);
    const nextNormalized = new Map<string, string>();
    for (const [prop, val] of rawMatched) nextNormalized.set(normalizeStyleKey(prop), val);

    for (const prevKey of el.appliedClassStyles.keys()) {
      if (!nextNormalized.has(prevKey) && !el.inlineStyles.has(prevKey)) {
        resetSingleStyleProp(this.kernel, el.id, el.opcode, prevKey);
      }
    }
    for (const [key, val] of nextNormalized) {
      if (el.inlineStyles.has(key) || el.appliedClassStyles.get(key) === val) continue;
      this.applyPropertyOrStyle(el, key, val);
    }
    el.appliedClassStyles = nextNormalized;
  }

  private applyInlineStyleString(el: NsAngularNode, value: string): void {
    for (const [prop, propVal] of parseInlineStyle(value, el.componentStylesheet?.rootVariables)) {
      const key = normalizeStyleKey(prop);
      el.inlineStyles.set(key, propVal);
      this.applyPropertyOrStyle(el, key, propVal);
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
    for (const child of textParent.children) if (child.kind === 'text') combined += child.value;
    textParent.value = combined;
    setWidgetStringProp(this.kernel, textParent.id, textParent.opcode, 1, combined);
  }

  private syncNodeClickable(node: NsAngularNode): void {
    const isClickable =
      (node.listeners.get('tap')?.size ?? 0) + (node.listeners.get('click')?.size ?? 0) > 0;
    syncClickableState(node.id, isClickable, this.activeClickable, this.pendingClickable, node.destroyed);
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

  private setEnabledState(el: NsAngularNode, enabled: boolean): void {
    applyEnabledFlag(this.kernel, el.id, el.opcode, enabled, (disabled) => {
      if (disabled) this.disabledNodes.add(el);
      else this.disabledNodes.delete(el);
    });
  }

  private applyLegacyGridProp(el: NsAngularNode, norm: string, value: unknown): boolean {
    if (norm === 'columns' || norm === 'rows') {
      const str = convertLegacyGridTracks(value);
      if (str) {
        if (norm === 'columns') forwardHeadlessGridTemplate(this.kernel, el.id, str);
        setWidgetStringProp(
          this.kernel, el.id, WidgetOpcode.VIEW,
          norm === 'columns'
            ? MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS
            : MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS,
          str,
        );
      }
      return true;
    }
    if (
      norm !== 'row' && norm !== 'rowSpan' && norm !== 'col' &&
      norm !== 'column' && norm !== 'colSpan' && norm !== 'columnSpan'
    ) {
      return false;
    }
    let gp = this.gridPlacements.get(el);
    if (!gp) { gp = {}; this.gridPlacements.set(el, gp); }
    const isRow = norm === 'row' || norm === 'rowSpan';
    if (norm === 'row') gp.row = value;
    else if (norm === 'rowSpan') gp.rowSpan = value;
    else if (norm === 'col' || norm === 'column') gp.col = value;
    else gp.colSpan = value;
    const placement = formatLegacyGridPlacement(
      isRow ? gp.row : gp.col,
      isRow ? gp.rowSpan : gp.colSpan,
    );
    if (placement) {
      setWidgetStringProp(
        this.kernel, el.id, WidgetOpcode.VIEW,
        isRow ? MASON_VIEW_STYLE_PROPS.GRID_ROW : MASON_VIEW_STYLE_PROPS.GRID_COLUMN,
        placement,
      );
    }
    return true;
  }

  private applyPropertyOrStyle(el: NsAngularNode, key: string, value: unknown): void {
    if (el.id === NODE_ID_NULL || el.destroyed) return;
    const norm = normalizeStyleKey(key);

    if (norm === 'style') { if (typeof value === 'string') this.applyInlineStyleString(el, value); return; }
    if (norm === 'enabled' || norm === 'isEnabled') {
      this.setEnabledState(el, value !== null && value !== undefined && parseBool(value));
      return;
    }
    if (norm === 'disabled' || norm === 'isDisabled') {
      this.setEnabledState(el, !(value !== null && value !== undefined && parseBool(value)));
      return;
    }
    if (norm === 'onTap' || norm === 'onClick' || norm === 'tap') {
      this.onTapPropUnlisten.get(el.id)?.();
      this.onTapPropUnlisten.delete(el.id);
      if (typeof value === 'function') {
        this.onTapPropUnlisten.set(el.id, this.listen(el, 'tap', value as (event: unknown) => boolean | void));
      }
      return;
    }
    if (this.applyLegacyGridProp(el, norm, value)) return;

    const normalizedVal =
      value === null || value === undefined
        ? norm === 'text' || norm === 'textContent' || (norm === 'value' && el.opcode === WidgetOpcode.INPUT)
          ? ''
          : value
        : value;

    applyPropToKernel(this.kernel, el.id, el.opcode, norm, normalizedVal, {
      onTextChange: (text) => { el.value = text; },
    });
  }
}
