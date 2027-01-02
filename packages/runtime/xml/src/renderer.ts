import {
  MASON_VIEW_STYLE_PROPS,
  applyPropToKernel,
  flushClickableChanges as flushHostClickableChanges,
  forwardHeadlessGridTemplate,
  hasGlobalDescendantRules,
  normalizeStyleKey,
  resetSingleStyleProp as resetHostSingleStyleProp,
  syncClickableState as syncHostClickableState,
} from '@ns-experiment/host';
import {
  DisplayMode,
  FlexDirection,
  JsKernelBackend,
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
  flush,
  insertBefore,
  removeChild,
  resolveLayoutBackendId,
  setDefaultLayoutBackend,
  setRoot,
  setStyleF32,
  setStyleI32,
  setWidgetStringProp,
  type Kernel,
  type LayoutBackendSpec,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  NsXmlElement,
  type MountXmlOptions,
  type MountedXmlTree,
  type NsXmlEventData,
  type NsXmlEventListener,
  type NsXmlFrameLike,
  type NsXmlPageLike,
  type NsXmlRendererConfig,
  type XmlRegionRendererHost,
} from './element.js';
import {
  LegacyLayoutKind,
  applyLegacyContainerDefaults,
  convertLegacyGridTracks,
  formatLegacyGridPlacement,
  getLegacyLayoutKind,
} from './legacy.js';
import { parseXml, type XmlElementNode } from './parser.js';
import { mountAstTree } from './regions.js';
import { DEFAULT_TAG_OPCODES, getRegisteredElementOpcode } from './registry.js';
import {
  getGlobalStylesheets,
  matchElementStyles,
  parseInlineStyle,
  type CompiledStylesheet,
} from './styles.js';

export {
  NsXmlElement,
  type MountXmlOptions,
  type MountedXmlTree,
  type NsXmlEventData,
  type NsXmlEventListener,
  type NsXmlFrameLike,
  type NsXmlPageLike,
  type NsXmlRendererConfig,
};

export class NsXmlRenderer implements XmlRegionRendererHost {
  readonly kernel: Kernel;
  /** @internal */ readonly onMutateHook?: (() => void) | undefined;
  /** @internal */ readonly onFrameElementHook?:
    | ((el: NsXmlElement, defaultPage: string | undefined) => void)
    | undefined;

  private readonly customTagMap: Record<string, number>;
  private readonly onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined;

  private readonly nodesById = new Map<NodeId, NsXmlElement>();
  private readonly activeClickable = new Set<NodeId>();
  private readonly pendingClickable = new Map<NodeId, boolean>();
  private readonly absoluteLayoutNodes = new WeakSet<NsXmlElement>();
  private readonly pendingGridTemplates = new Map<NodeId, string>();

  constructor(kernel: Kernel, config: NsXmlRendererConfig = {}) {
    this.kernel = kernel;
    if (config.backend !== undefined) {
      setDefaultLayoutBackend(config.backend);
    }
    this.customTagMap = { ...(config.customTags ?? {}) };
    this.onMutateHook = config.onMutate;
    this.onNodeClickableChange = config.onNodeClickableChange;
    this.onFrameElementHook = config.onFrameElement;
  }

  getNodeById(nodeId: NodeId): NsXmlElement | undefined {
    return this.nodesById.get(nodeId);
  }

  getActiveNodeCount(): number {
    return this.nodesById.size;
  }

  flushClickableChanges(): void {
    flushHostClickableChanges(this.pendingClickable, this.nodesById, this.onNodeClickableChange);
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
    this.onMutateHook?.();
    return el;
  }

  insertElement(parent: NsXmlElement, child: NsXmlElement, anchor: NsXmlElement | null = null): void {
    if (child.parent) this.detachChild(child.parent, child);
    child.parent = parent;
    const anchorIdx = anchor ? parent.children.indexOf(anchor) : -1;
    if (anchorIdx !== -1) parent.children.splice(anchorIdx, 0, child);
    else parent.children.push(child);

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

    if (this.hasAnyDescendantRules(child)) this.syncSubtreeStyles(child);
    this.onMutateHook?.();
  }

  detachChild(parent: NsXmlElement, child: NsXmlElement): void {
    const idx = parent.children.indexOf(child);
    if (idx !== -1) parent.children.splice(idx, 1);
    if (
      parent.id !== NODE_ID_NULL &&
      child.id !== NODE_ID_NULL &&
      !parent.destroyed &&
      !child.destroyed
    ) {
      removeChild(this.kernel, parent.id, child.id);
    }
    child.parent = null;
    this.onMutateHook?.();
  }

  destroyElement(el: NsXmlElement): void {
    if (el.destroyed) return;
    if (el.children.length > 0) {
      for (const child of [...el.children]) this.destroyElement(child);
      el.children.length = 0;
    }
    if (el.parent) this.detachChild(el.parent, el);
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
    this.onMutateHook?.();
  }

  addEventListener(el: NsXmlElement, eventName: string, handler: NsXmlEventListener): void {
    let bucket = el.listeners.get(eventName);
    if (!bucket) {
      bucket = new Set();
      el.listeners.set(eventName, bucket);
    }
    bucket.add(handler);
    if (eventName === 'tap' || eventName === 'click') this.syncClickable(el);
  }

  removeEventListener(el: NsXmlElement, eventName: string, handler?: NsXmlEventListener): void {
    const bucket = el.listeners.get(eventName);
    if (!bucket) return;
    if (!handler) {
      el.listeners.delete(eventName);
    } else {
      bucket.delete(handler);
      if (bucket.size === 0) el.listeners.delete(eventName);
    }
    if (eventName === 'tap' || eventName === 'click') this.syncClickable(el);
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
      this.refreshStylesAfterIdentityChange(el);
      return;
    }
    if (name === 'class') {
      el.classes.clear();
      for (const tok of value.split(/\s+/)) {
        if (tok) el.classes.add(tok);
      }
      this.refreshStylesAfterIdentityChange(el);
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
      this.refreshStylesAfterIdentityChange(el);
      return;
    }
    if (name === 'class') {
      const str = value === null || value === undefined ? '' : String(value);
      el.attributes.set(name, str);
      el.classes.clear();
      for (const tok of str.split(/\s+/)) {
        if (tok) el.classes.add(tok);
      }
      this.refreshStylesAfterIdentityChange(el);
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
      if (fallback !== undefined) this.applyPropertyOrStyle(el, norm, fallback);
      else this.resetSingleStyleProp(el, norm);
      return;
    }
    el.explicitStyleAttrs.set(norm, value);
    this.applyPropertyOrStyle(el, name, value);
  }

  mount(root: NsXmlElement, viewport?: { width: number; height: number }): number {
    setRoot(this.kernel, root.id);
    let drained = 0;
    if (this.hasPendingHeadlessGridTemplates()) {
      drained += flush(this.kernel);
      this.applyPendingHeadlessGridTemplates();
    }
    if (viewport) computeLayout(this.kernel, root.id, viewport.width, viewport.height);
    drained += flush(this.kernel);
    this.flushClickableChanges();
    return drained;
  }

  flush(): number {
    let drained = 0;
    if (this.hasPendingHeadlessGridTemplates()) {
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
    for (const [nodeId, tpl] of this.pendingGridTemplates) {
      forwardHeadlessGridTemplate(this.kernel, nodeId, tpl);
    }
    this.pendingGridTemplates.clear();
  }

  mountXml(xmlSource: string, options: MountXmlOptions = {}): MountedXmlTree {
    const fileName = options.moduleName ? `${options.moduleName}.xml` : '<xml>';
    return this.mountAst(parseXml(xmlSource, fileName), options);
  }

  mountAst(ast: XmlElementNode, options: MountXmlOptions = {}): MountedXmlTree {
    return mountAstTree(this, ast, options);
  }

  syncElementStyles(el: NsXmlElement): void {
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
        if (explicitAttr !== undefined) this.applyPropertyOrStyle(el, prevKey, explicitAttr);
        else this.resetSingleStyleProp(el, prevKey);
      }
    }

    for (const [key, val] of nextNormalized) {
      if (el.inlineStyles.has(key) || el.explicitStyleAttrs.has(key)) continue;
      if (el.appliedClassStyles.get(key) === val) continue;
      this.applyPropertyOrStyle(el, key, val);
    }

    el.appliedClassStyles = nextNormalized;
  }

  private syncClickable(node: NsXmlElement): void {
    const isClickable =
      (node.listeners.get('tap')?.size ?? 0) + (node.listeners.get('click')?.size ?? 0) > 0;
    syncHostClickableState(
      node.id,
      isClickable,
      this.activeClickable,
      this.pendingClickable,
      node.destroyed,
    );
  }

  private refreshStylesAfterIdentityChange(el: NsXmlElement): void {
    this.syncElementStyles(el);
    if (this.hasAnyDescendantRules(el) && el.children.length > 0) {
      this.syncChildrenStyles(el);
    }
  }

  private hasAnyDescendantRules(el: NsXmlElement): boolean {
    return Boolean(el.componentStylesheet?.hasDescendantRules || hasGlobalDescendantRules());
  }

  private syncSubtreeStyles(el: NsXmlElement): void {
    this.syncElementStyles(el);
    this.syncChildrenStyles(el);
  }

  private syncChildrenStyles(el: NsXmlElement): void {
    for (const child of el.children) this.syncSubtreeStyles(child);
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
        if (fallback !== undefined) this.applyPropertyOrStyle(el, prevKey, fallback);
        else this.resetSingleStyleProp(el, prevKey);
      }
    }
    for (const [sk, sv] of nextMap) {
      const prev = el.inlineStyles.get(sk);
      el.inlineStyles.set(sk, sv);
      if (!Object.is(prev, sv)) this.applyPropertyOrStyle(el, sk, sv);
    }
  }

  private resetSingleStyleProp(el: NsXmlElement, key: string): void {
    if (el.id === NODE_ID_NULL || el.destroyed) return;
    const legacyKind = getLegacyLayoutKind(el.tag);
    const isStretchShell =
      legacyKind === LegacyLayoutKind.PAGE ||
      legacyKind === LegacyLayoutKind.FRAME ||
      legacyKind === LegacyLayoutKind.TAB_VIEW;
    const defaultDisplay = legacyKind === LegacyLayoutKind.GRID ? DisplayMode.GRID : DisplayMode.FLEX;
    const defaultFlexDirection =
      legacyKind === LegacyLayoutKind.FLEXBOX ||
      legacyKind === LegacyLayoutKind.WRAP ||
      legacyKind === LegacyLayoutKind.ACTION_BAR
        ? FlexDirection.ROW
        : FlexDirection.COLUMN;

    resetHostSingleStyleProp(this.kernel, el.id, el.opcode, key, {
      defaultDisplay,
      defaultFlexDirection,
      defaultFlexGrow: isStretchShell ? 1 : 0,
    });
  }

  private recordHeadlessGridTemplate(nodeId: NodeId, template: string): void {
    if (this.kernel.backend instanceof JsKernelBackend) {
      this.pendingGridTemplates.set(nodeId, template);
    }
  }

  private applyPropertyOrStyle(el: NsXmlElement, key: string, value: unknown): void {
    if (el.id === NODE_ID_NULL || el.destroyed || value === undefined || value === null) return;
    const norm = normalizeStyleKey(key);

    if (norm === 'style') {
      if (typeof value === 'string') this.applyInlineStyleString(el, value);
      return;
    }

    // Legacy NativeScript GridLayout track / child placement attributes
    if (norm === 'columns') {
      const str = convertLegacyGridTracks(value);
      if (str) {
        this.recordHeadlessGridTemplate(el.id, str);
        forwardHeadlessGridTemplate(this.kernel, el.id, str);
        setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS, str);
      }
      return;
    }
    if (norm === 'rows') {
      const str = convertLegacyGridTracks(value);
      if (str) {
        setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS, str);
      }
      return;
    }
    if (norm === 'row' || norm === 'rowSpan') {
      if (norm === 'row') el.gridPlacement.row = value;
      else el.gridPlacement.rowSpan = value;
      const placement = formatLegacyGridPlacement(el.gridPlacement.row, el.gridPlacement.rowSpan);
      if (placement) {
        setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.GRID_ROW, placement);
      }
      return;
    }
    if (norm === 'col' || norm === 'column' || norm === 'colSpan' || norm === 'columnSpan') {
      if (norm === 'col' || norm === 'column') el.gridPlacement.col = value;
      else el.gridPlacement.colSpan = value;
      const placement = formatLegacyGridPlacement(el.gridPlacement.col, el.gridPlacement.colSpan);
      if (placement) {
        setWidgetStringProp(this.kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.GRID_COLUMN, placement);
      }
      return;
    }

    applyPropToKernel(this.kernel, el.id, el.opcode, key, value, {
      onTextChange: (text) => {
        el.text = text;
      },
      onGridTemplateColumns: (tpl) => {
        this.recordHeadlessGridTemplate(el.id, tpl);
      },
    });
  }
}
