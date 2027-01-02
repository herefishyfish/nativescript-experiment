import {
  DisplayMode,
  FlexDirection,
  NODE_ID_NULL,
  PositionType,
  StyleProp,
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
  setStyleI32,
  setWidgetStringProp,
  type Kernel,
  type LayoutBackendSpec,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  DEFAULT_TAG_OPCODES,
  MASON_VIEW_STYLE_PROPS,
  findNextRealAnchorId,
  flushClickableChanges as flushClickableChangesHelper,
  isTextAggregatingOpcode,
  normalizeStyleKey,
  nowMs,
  resetSingleStyleProp,
  syncClickableState as syncClickableStateHelper,
} from '@ns-experiment/host';
import { createRenderer, queuePostFlushCb, type Component } from '@vue/runtime-core';
import { LegacyLayoutKind, applyLegacyContainerDefaults } from './legacy.js';
import { NS_VUE_BUILTIN_COMPONENTS } from './components.js';
import {
  hasRegisteredDescendantRules,
  matchVueElementStyles,
  onVueStylesRegistered,
} from './styles.js';
import {
  applyVueProp,
  collectExplicitInlineKeys,
  createElementClassList,
  createElementStyleProxy,
  dispatchNsVueEvent,
  hasExplicitPosition,
  isConnectedToRoot,
  parseClassTokens,
  syncMergedClasses,
  type NsVueApp,
  type NsVueAppOptions,
  type NsVueClassList,
  type NsVueElement,
  type NsVueElementInternal,
  type NsVueEventListener,
  type NsVueNode,
  type NsVueRendererConfig,
  type NsVueRendererOptions,
  type NsVueViewport,
} from './renderer-props.js';

export {
  dispatchNsVueEvent,
  type NsVueApp,
  type NsVueAppOptions,
  type NsVueClassList,
  type NsVueElement,
  type NsVueEventListener,
  type NsVueNode,
  type NsVueRendererConfig,
  type NsVueRendererOptions,
  type NsVueViewport,
};

/**
 * Creates Vue 3 Custom Renderer `nodeOps` + `patchProp` emitting directly into
 * `@ns-experiment/kernel` SAB commands with zero browser DOM dependencies.
 */
export function createNsVueRendererOptions(
  kernel: Kernel,
  config: NsVueRendererConfig = {},
): NsVueRendererOptions {
  if (config.backend !== undefined) setDefaultLayoutBackend(config.backend);
  const tagMap: Record<string, number> = {
    ...DEFAULT_TAG_OPCODES,
    ...(config.customTags ?? {}),
  };
  let extraOnMutate: (() => void) | undefined;
  const notifyMutate = (): void => {
    config.onMutate?.();
    extraOnMutate?.();
  };
  const onNodeClickableChange = config.onNodeClickableChange;

  const nodesById = new Map<NodeId, NsVueNode>();
  const elementsByIdAttr = new Map<string, NsVueElement>();
  const activeClickable = new Set<NodeId>();
  const pendingClickable = new Map<NodeId, boolean>();
  const absoluteLayoutNodes = new WeakSet<NsVueElement>();
  let rootElementRef: NsVueElement | null = null;
  let disposed = false;

  const syncClickableState = (node: NsVueElement): void => {
    syncClickableStateHelper(
      node.id,
      Boolean(node.listeners['tap'] || node.listeners['click']),
      activeClickable,
      pendingClickable,
      node.destroyed,
    );
  };

  const applyMatchedCss = (el: NsVueElementInternal): void => {
    if (el.id === NODE_ID_NULL || el.destroyed) return;
    const rawMatched = matchVueElementStyles(el);
    if (rawMatched.size === 0 && el.appliedCssProps.size === 0) return;

    const nextNormalized = new Map<string, string>();
    for (const [rawProp, val] of rawMatched) {
      nextNormalized.set(normalizeStyleKey(rawProp), val);
    }
    const inlineKeys = collectExplicitInlineKeys(el);
    let changed = false;

    for (const prevProp of el.appliedCssProps.keys()) {
      if (!nextNormalized.has(prevProp) && !inlineKeys.has(prevProp)) {
        resetSingleStyleProp(kernel, el.id, el.opcode, prevProp);
        changed = true;
      }
    }
    for (const [normProp, val] of nextNormalized) {
      if (el.appliedCssProps.get(normProp) !== val && !inlineKeys.has(normProp)) {
        applyVueProp(kernel, el, normProp, val, syncClickableState);
        changed = true;
      }
    }

    el.appliedCssProps = nextNormalized;
    if (changed) notifyMutate();
  };

  const reapplyStylesSubtree = (el: NsVueElement): void => {
    applyMatchedCss(el as NsVueElementInternal);
    for (const child of el.children) {
      if (child.kind === 'element') reapplyStylesSubtree(child as NsVueElement);
    }
  };

  const unsubscribeStyles = onVueStylesRegistered(() => {
    if (!disposed && rootElementRef && !rootElementRef.destroyed) {
      reapplyStylesSubtree(rootElementRef);
    }
  });

  const createClassList = (el: NsVueElementInternal): NsVueClassList =>
    createElementClassList(el, (target) => {
      if (hasRegisteredDescendantRules()) reapplyStylesSubtree(target);
      else applyMatchedCss(target);
    });

  const createStyleProxy = (el: NsVueElementInternal): Record<string, unknown> =>
    createElementStyleProxy(kernel, el, syncClickableState, notifyMutate);

  const flushClickableChanges = (): void => {
    flushClickableChangesHelper(pendingClickable, nodesById, onNodeClickableChange);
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
      if (child.kind === 'text') combined += child.text;
    }
    textParent.text = combined;
    setWidgetStringProp(kernel, textParent.id, textParent.opcode, 1, combined);
    notifyMutate();
  };

  const detachFromParent = (child: NsVueNode, prevParent: NsVueElement): void => {
    const oldIdx = prevParent.children.indexOf(child);
    if (oldIdx !== -1) prevParent.children.splice(oldIdx, 1);
    if (child.kind === 'text' && isTextAggregatingOpcode(prevParent.opcode)) {
      syncTextElementContent(prevParent);
    } else if (prevParent.id !== NODE_ID_NULL && child.id !== NODE_ID_NULL) {
      removeChild(kernel, prevParent.id, child.id);
    }
  };

  const insert = (child: NsVueNode, parent: NsVueElement, anchor?: NsVueNode | null): void => {
    if (child.parent) detachFromParent(child, child.parent);
    child.parent = parent;
    const anchorIdx = anchor ? parent.children.indexOf(anchor) : -1;
    if (anchorIdx !== -1) parent.children.splice(anchorIdx, 0, child);
    else parent.children.push(child);

    if (child.kind === 'text') {
      if (isTextAggregatingOpcode(parent.opcode)) {
        syncTextElementContent(parent);
        return;
      }
      if (child.id === NODE_ID_NULL && child.text.trim().length === 0) return;
      materializeTextNode(child);
    }

    if (child.kind === 'element' && hasRegisteredDescendantRules()) {
      reapplyStylesSubtree(child as NsVueElement);
    }

    if (parent.id !== NODE_ID_NULL && child.id !== NODE_ID_NULL) {
      if (
        absoluteLayoutNodes.has(parent) &&
        (child.kind !== 'element' || !hasExplicitPosition(child as NsVueElementInternal))
      ) {
        setStyleI32(kernel, child.id, StyleProp.POSITION_TYPE, PositionType.ABSOLUTE);
      }
      const realAnchorId =
        anchorIdx !== -1 ? findNextRealAnchorId(parent.children, anchorIdx + 1) : NODE_ID_NULL;
      if (realAnchorId !== NODE_ID_NULL) insertBefore(kernel, parent.id, child.id, realAnchorId);
      else appendChild(kernel, parent.id, child.id);
      notifyMutate();
    }
  };

  const destroySubtree = (node: NsVueNode): void => {
    if (node.destroyed) return;
    if (node.kind === 'element') {
      const el = node as NsVueElement;
      if (el.idAttr && elementsByIdAttr.get(el.idAttr) === el) {
        elementsByIdAttr.delete(el.idAttr);
      }
      if (el.children.length > 0) {
        for (const c of [...el.children]) destroySubtree(c);
        el.children.length = 0;
      }
      for (const k of Object.keys(el.listeners)) delete el.listeners[k];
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
      child.parent = null;
      detachFromParent(child, parent);
    }
    if (!child.destroyed) {
      destroySubtree(child);
      notifyMutate();
    }
  };

  const patchProp = (
    el: NsVueElement,
    key: string,
    prevValue: unknown,
    nextValue: unknown,
  ): void => {
    if (
      prevValue === null &&
      Object.prototype.hasOwnProperty.call(el.props, key) &&
      el.props[key] === nextValue
    ) {
      return;
    }
    el.props[key] = nextValue;
    const internal = el as NsVueElementInternal;

    if (key === 'class') {
      const propClasses = (internal._propClasses ??= new Set<string>());
      propClasses.clear();
      parseClassTokens(nextValue, propClasses);
      syncMergedClasses(internal);
      if (hasRegisteredDescendantRules()) reapplyStylesSubtree(el);
      else applyMatchedCss(internal);
      return;
    }

    if (key === 'id') {
      if (el.idAttr && elementsByIdAttr.get(el.idAttr) === el) {
        elementsByIdAttr.delete(el.idAttr);
      }
      const nextId =
        typeof nextValue === 'string' && nextValue.trim().length > 0 ? nextValue.trim() : null;
      el.idAttr = nextId;
      if (nextId) elementsByIdAttr.set(nextId, el);
      applyMatchedCss(internal);
      return;
    }

    if (key.startsWith('data-v-')) {
      if (nextValue === null || nextValue === undefined || nextValue === false) {
        el.scopeIds.delete(key);
      } else {
        el.scopeIds.add(key);
      }
      applyMatchedCss(internal);
      return;
    }

    applyVueProp(kernel, el, key, nextValue, syncClickableState, prevValue);
    notifyMutate();
  };

  const findElementInTree = (
    start: NsVueElement | null,
    predicate: (el: NsVueElement) => boolean,
  ): NsVueElement | null => {
    if (!start || start.destroyed) return null;
    const queue: NsVueElement[] = [start];
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i]!;
      if (predicate(current)) return current;
      for (const child of current.children) {
        if (child.kind === 'element' && !child.destroyed) {
          queue.push(child as NsVueElement);
        }
      }
    }
    return null;
  };

  const querySelector = (selector: string): NsVueElement | null => {
    const trimmed = selector.trim();
    if (!trimmed) return null;
    if (trimmed === 'body' || trimmed === '#root') {
      return rootElementRef && !rootElementRef.destroyed ? rootElementRef : null;
    }
    if (trimmed.startsWith('#')) {
      const targetId = trimmed.slice(1);
      const found = elementsByIdAttr.get(targetId);
      if (found && !found.destroyed && isConnectedToRoot(found, rootElementRef)) return found;
      return findElementInTree(rootElementRef, (el) => el.idAttr === targetId);
    }
    if (trimmed.startsWith('.')) {
      const cls = trimmed.slice(1);
      return findElementInTree(rootElementRef, (el) => el.classes.has(cls));
    }
    const lower = trimmed.toLowerCase();
    return findElementInTree(rootElementRef, (el) => el.tag.toLowerCase() === lower);
  };

  const createText = (text: string): NsVueNode => ({
    id: NODE_ID_NULL,
    opcode: WidgetOpcode.TEXT,
    tag: '#text',
    kind: 'text',
    parent: null,
    text,
    destroyed: false,
  });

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

      const el: NsVueElementInternal = {
        id,
        opcode,
        tag: type,
        kind: 'element',
        backendId,
        parent: null,
        children: [],
        props: {},
        listeners: {},
        classes: new Set<string>(),
        scopeIds: new Set<string>(),
        idAttr: null,
        appliedCssProps: new Map<string, string>(),
        text: '',
        destroyed: false,
        get classList(): NsVueClassList {
          return (el._classList ??= createClassList(el));
        },
        get style(): Record<string, unknown> {
          return (el._style ??= createStyleProxy(el));
        },
      };

      nodesById.set(id, el);
      const legacyKind = applyLegacyContainerDefaults(kernel, id, type);
      if (legacyKind === LegacyLayoutKind.ABSOLUTE) absoluteLayoutNodes.add(el);
      if (opcode === WidgetOpcode.SCROLL) {
        setStyleI32(kernel, id, StyleProp.DISPLAY, DisplayMode.FLEX);
        setStyleI32(kernel, id, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
        setWidgetStringProp(kernel, id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'hidden');
        setWidgetStringProp(kernel, id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'scroll');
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
      applyMatchedCss(el);
      notifyMutate();
      return el;
    },

    createText,
    createTextNode: createText,

    createComment: (text: string): NsVueNode => ({
      id: NODE_ID_NULL,
      opcode: 0,
      tag: '#comment',
      kind: 'comment',
      parent: null,
      text,
      destroyed: false,
    }),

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
          const anchorId =
            idx !== -1 ? findNextRealAnchorId(node.parent.children, idx + 1) : NODE_ID_NULL;
          if (anchorId !== NODE_ID_NULL) insertBefore(kernel, node.parent.id, node.id, anchorId);
          else appendChild(kernel, node.parent.id, node.id);
          notifyMutate();
        }
        return;
      }
      if (node.id !== NODE_ID_NULL) {
        setWidgetStringProp(kernel, node.id, WidgetOpcode.TEXT, 1, text);
        notifyMutate();
      }
    },

    setElementText(el: NsVueElement, text: string): void {
      if (el.children.length > 0) {
        for (const c of [...el.children]) remove(c);
      }
      el.text = text;
      if (isTextAggregatingOpcode(el.opcode)) {
        setWidgetStringProp(kernel, el.id, el.opcode, 1, text);
        notifyMutate();
      }
    },

    insert,
    insertNode: (parent, child, anchor) => insert(child, parent, anchor),
    remove,
    removeNode: (_parent, child) => remove(child),
    parentNode: (node) => node.parent,
    nextSibling(node) {
      if (!node.parent) return null;
      const idx = node.parent.children.indexOf(node);
      return idx !== -1 ? (node.parent.children[idx + 1] ?? null) : null;
    },

    patchProp,
    setProp(el, key, value) {
      this.patchProp(el, key, el.props[key], value);
    },
    setScopeId(el, id) {
      if (!id) return;
      el.scopeIds.add(id);
      el.props[id] = '';
      applyMatchedCss(el as NsVueElementInternal);
    },
    querySelector,
    setRootElement(root) {
      rootElementRef = root;
    },
    setOnMutate(hook) {
      extraOnMutate = hook;
    },
    reapplyStyles(root) {
      const target = root ?? rootElementRef;
      if (target && !target.destroyed) reapplyStylesSubtree(target);
    },

    mount(root, viewport) {
      rootElementRef = root;
      setRoot(kernel, root.id);
      if (viewport) computeLayout(kernel, root.id, viewport.width, viewport.height);
      return flushNow();
    },

    flush: flushNow,
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribeStyles();
      extraOnMutate = undefined;
      rootElementRef = null;
      nodesById.clear();
      elementsByIdAttr.clear();
      activeClickable.clear();
      pendingClickable.clear();
    },
    getNodeById: (nodeId) => nodesById.get(nodeId),
    getActiveNodeCount: () => nodesById.size,
    flushClickableChanges,

    dispatchNodeEvent(nodeId, eventName, event = { nodeId, eventName }) {
      const node = nodesById.get(nodeId);
      if (!node || node.destroyed || node.kind !== 'element') return false;
      return dispatchNsVueEvent(node as NsVueElement, eventName, event);
    },
  };
}

/**
 * Creates a real Vue 3 (`@vue/runtime-core`) application backed by `@ns-experiment/kernel`'s
 * zero-copy SAB command ring and MasonKit layout engine, with zero browser DOM dependencies.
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

  const runFlush = (withLayout: boolean): number => {
    if (withLayout && activeViewport) {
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

  const flushNow = (viewportOverride?: NsVueViewport): number => {
    if (viewportOverride) activeViewport = viewportOverride;
    return runFlush(mounted);
  };

  const scheduleAutoFlush = (): void => {
    dirty = true;
    if (!mounted || !autoFlush || flushScheduled) return;
    flushScheduled = true;
    queuePostFlushCb(() => {
      flushScheduled = false;
      if (mounted && dirty) runFlush(true);
    });
  };

  if (options.backend !== undefined) setDefaultLayoutBackend(options.backend);

  const onMutateHook = (): void => {
    options.onMutate?.();
    scheduleAutoFlush();
  };

  const ops: NsVueRendererOptions =
    options.ops ??
    createNsVueRendererOptions(kernel, {
      customTags: options.customTags,
      onNodeClickableChange: options.onNodeClickableChange,
    });
  ops.setOnMutate(onMutateHook);

  const renderer = createRenderer<NsVueNode, NsVueElement>(ops);
  const root =
    options.rootElement ?? ops.createElement('view', undefined, undefined, options.rootProps ?? null);
  ops.setRootElement(root);
  const app = renderer.createApp(rootComponent, options.props);

  if (options.registerBuiltins !== false) {
    for (const [name, comp] of Object.entries(NS_VUE_BUILTIN_COMPONENTS)) {
      app.component(name, comp);
    }
  }
  options.configureApp?.(app);

  return {
    app,
    root,
    renderer,
    ops,
    get lastFlushMs() { return _lastFlushMs; },
    get lastFlushUs() { return Math.round(_lastFlushMs * 1000); },
    get lastFlushed() { return _lastFlushed; },
    get totalFlushed() { return _totalFlushed; },
    get flushCount() { return _flushCount; },
    get activeNodeCount() { return ops.getActiveNodeCount(); },

    mount(viewport?: NsVueViewport): number {
      if (viewport) activeViewport = viewport;
      app.mount(root);
      mounted = true;
      dirty = false;
      setRoot(kernel, root.id);
      return runFlush(true);
    },

    unmount(): number {
      if (!mounted) return 0;
      mounted = false;
      flushScheduled = false;
      dirty = false;
      app.unmount();
      const drained = runFlush(false);
      if (options.ops) ops.setOnMutate(undefined);
      return drained;
    },

    flush: flushNow,
    dispatchNodeEvent: (nodeId, eventName, event = { nodeId, eventName }) =>
      ops.dispatchNodeEvent(nodeId, eventName, event),
  };
}

/** Ergonomic alias for `createNsVueApp`. */
export const createNativeScriptApp = createNsVueApp;
