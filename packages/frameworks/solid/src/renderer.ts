import {
  NODE_ID_NULL,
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
  setWidgetStringProp,
  type Kernel,
  type LayoutBackendSpec,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  DEFAULT_TAG_OPCODES,
  GESTURE_EVENT_TO_TYPE,
  GESTURE_TYPE_TO_EVENT,
  LAYOUT_AFFECTING_PROPS,
  applyPropToKernel,
  collectStyleEntries,
  disableGestureRecognizer,
  enableGestureRecognizer,
  findNextRealAnchorId,
  flushClickableChanges as flushHostClickableChanges,
  isTextAggregatingOpcode,
  normalizeStyleKey,
  resetSingleStyleProp,
  syncClickableState as syncHostClickableState,
} from '@ns-experiment/host';

export { DEFAULT_TAG_OPCODES, applyPropToKernel, resetSingleStyleProp };

export type NsSolidEventListener = (...args: unknown[]) => unknown;

export interface NsSolidEvent {
  readonly nodeId: number;
  readonly eventName: string;
}

export interface NsSolidValueEvent<T = string | number | boolean> extends NsSolidEvent {
  readonly value: T;
  readonly text: string;
  readonly target: { readonly value: T };
}

export interface NsSolidScrollEvent extends NsSolidEvent {
  readonly scrollX: number;
  readonly scrollY: number;
}

export interface NsSolidGestureEvent {
  readonly nodeId: NodeId | number;
  readonly type: number;
  readonly state: number;
  readonly x: number;
  readonly y: number;
  readonly deltaX?: number | undefined;
  readonly deltaY?: number | undefined;
  readonly scale?: number | undefined;
  readonly rotation?: number | undefined;
  readonly direction?: number | undefined;
  readonly timestamp?: number | undefined;
}

export interface NsSolidNode {
  id: NodeId;
  readonly opcode: number;
  readonly tag: string;
  readonly isText: boolean;
  backendId?: number;
  parent: NsSolidNode | null;
  children: NsSolidNode[];
  textValue?: string;
  readonly listeners: Record<string, NsSolidEventListener>;
  destroyed?: boolean;
}

export interface NsSolidRendererOptions {
  /** Optional default layout backend (`'standard'`, `'mason'`, `'yoga'`, or numeric ID). */
  backend?: LayoutBackendSpec | undefined;
  /** Additional custom tag-name to widget opcode mappings (`0xA3..0xFF`). */
  customTags?: Readonly<Record<string, number>> | undefined;
  /** Optional hook notified whenever a host mutation queues SAB commands. */
  onMutate?: ((layoutDirty: boolean) => void) | undefined;
  /**
   * Optional host hook notified after SAB ring flush whenever a node gains or
   * loses interactive `tap`/`click` listeners (e.g. `NsAndroidRuntime.setNodeClickable`).
   */
  onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined;
}

function parseEventPropName(name: string): string | null {
  if (name === 'tap') return 'tap';
  if (name.startsWith('on:') && name.length > 3) return name.slice(3);
  if (name.startsWith('on') && name.length > 2) {
    const code = name.charCodeAt(2);
    if (code >= 65 && code <= 90) return name[2]!.toLowerCase() + name.slice(3);
  }
  return null;
}

function normalizeEventListener(value: unknown): NsSolidEventListener | null {
  if (typeof value === 'function') return value as NsSolidEventListener;
  // SolidJS event tuple syntax: onClick={[handler, data]}
  if (Array.isArray(value) && typeof value[0] === 'function') {
    const fn = value[0] as (data: unknown, ev: unknown) => unknown;
    const data = value[1];
    return (ev?: unknown) => fn(data, ev);
  }
  return null;
}

export function dispatchNsSolidEvent(
  node: NsSolidNode,
  eventName: string,
  ...args: unknown[]
): boolean {
  const listeners = node.listeners;
  const primary = listeners[eventName];
  let fallback: NsSolidEventListener | undefined;
  if (eventName === 'tap') fallback = listeners['click'];
  else if (eventName === 'click') fallback = listeners['tap'];
  else if (eventName === 'textChange') fallback = listeners['input'] ?? listeners['change'];
  else if (eventName === 'input') fallback = listeners['textChange'];
  else if (eventName === 'returnPress') fallback = listeners['return'] ?? listeners['submit'];
  else if (eventName === 'return') fallback = listeners['returnPress'] ?? listeners['submit'];
  else if (eventName === 'submit') fallback = listeners['returnPress'] ?? listeners['return'];
  else if (eventName === 'gestureTap') fallback = listeners['tap'] ?? listeners['click'];

  if (!primary && !fallback) return false;
  primary?.(...args);
  if (fallback && fallback !== primary) fallback(...args);
  return true;
}

export interface NsSolidRenderer {
  readonly kernel: Kernel;
  createElement(tag: string, backend?: LayoutBackendSpec): NsSolidNode;
  createTextNode(value: string): NsSolidNode;
  replaceText(textNode: NsSolidNode, value: string): void;
  setProperty(node: NsSolidNode, name: string, value: unknown, prev?: unknown): void;
  setProp(node: NsSolidNode, name: string, value: unknown, prev?: unknown): void;
  insertNode(parent: NsSolidNode, node: NsSolidNode, anchor?: NsSolidNode): void;
  isTextNode(node: NsSolidNode): boolean;
  removeNode(parent: NsSolidNode, node: NsSolidNode): void;
  destroySubtree(node: NsSolidNode): void;
  getParentNode(node: NsSolidNode): NsSolidNode | undefined;
  getFirstChild(node: NsSolidNode): NsSolidNode | undefined;
  getNextSibling(node: NsSolidNode): NsSolidNode | undefined;
  getNodeById(nodeId: NodeId): NsSolidNode | undefined;
  getActiveNodeCount(): number;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
  dispatchGestureEvent(event: NsSolidGestureEvent): boolean;
  flushClickableChanges(): void;
  mount(rootNode: NsSolidNode, viewport?: { width: number; height: number }): number;
  flush(): number;
}

/** Internal WeakMap tracking which `NsSolidRenderer` owns each `NsSolidNode`. */
export const solidNodeRendererMap = new WeakMap<NsSolidNode, NsSolidRenderer>();

/**
 * Creates a SolidJS Universal Renderer (`solid-js/universal`) host over
 * `@ns-experiment/kernel`'s flat `NodeId` SAB intrinsics.
 */
export function createNsSolidRenderer(
  kernel: Kernel,
  options: NsSolidRendererOptions = {},
): NsSolidRenderer {
  if (options.backend !== undefined) setDefaultLayoutBackend(options.backend);

  const tagMap: Record<string, number> = {
    ...DEFAULT_TAG_OPCODES,
    ...(options.customTags ?? {}),
  };

  const notifyMutate = options.onMutate;
  const onNodeClickableChange = options.onNodeClickableChange;

  const nodesById = new Map<NodeId, NsSolidNode>();
  const appliedProps = new WeakMap<NsSolidNode, Map<string, unknown>>();
  const activeClickable = new Set<NodeId>();
  const pendingClickable = new Map<NodeId, boolean>();
  const activeGestures = new Map<NodeId, Set<number>>();
  const pendingDestroy = new Set<NsSolidNode>();

  const syncClickable = (node: NsSolidNode): void => {
    const isClickable = Boolean(node.listeners['tap'] || node.listeners['click']);
    syncHostClickableState(node.id, isClickable, activeClickable, pendingClickable, Boolean(node.destroyed));
  };

  const flushClickableChanges = (): void => {
    flushHostClickableChanges(pendingClickable, nodesById, onNodeClickableChange);
  };

  const enableGestureOnNode = (node: NsSolidNode, gestureType: number): void => {
    if (node.id === NODE_ID_NULL || node.destroyed) return;
    let set = activeGestures.get(node.id);
    if (!set) {
      set = new Set();
      activeGestures.set(node.id, set);
    }
    if (!set.has(gestureType)) {
      set.add(gestureType);
      enableGestureRecognizer(kernel, node.id, gestureType);
      notifyMutate?.(false);
    }
  };

  const disableGestureOnNode = (node: NsSolidNode, gestureType: number): void => {
    if (node.id === NODE_ID_NULL) return;
    const set = activeGestures.get(node.id);
    if (set && set.delete(gestureType)) {
      if (!node.destroyed) {
        disableGestureRecognizer(kernel, node.id, gestureType);
        notifyMutate?.(false);
      }
      if (set.size === 0) activeGestures.delete(node.id);
    }
  };

  const detachKernelId = (id: NodeId): void => {
    nodesById.delete(id);
    activeClickable.delete(id);
    pendingClickable.delete(id);
    activeGestures.delete(id);
    destroyNode(kernel, id);
  };

  const materializeTextNode = (node: NsSolidNode): void => {
    if (node.id !== NODE_ID_NULL || node.destroyed) return;
    const id = createNode(kernel, WidgetOpcode.TEXT);
    node.id = id;
    nodesById.set(id, node);
    if (node.textValue && node.textValue.length > 0) {
      setWidgetStringProp(kernel, id, WidgetOpcode.TEXT, 1, node.textValue);
    }
  };

  const syncTextElementContent = (textParent: NsSolidNode): void => {
    if (textParent.id === NODE_ID_NULL || textParent.destroyed) return;
    let combined = '';
    for (const child of textParent.children) {
      if (child.isText) combined += child.textValue ?? '';
    }
    if (textParent.textValue === combined) return;
    textParent.textValue = combined;
    setWidgetStringProp(kernel, textParent.id, textParent.opcode, 1, combined);
    notifyMutate?.(false);
  };

  const rebindBackend = (node: NsSolidNode, spec: LayoutBackendSpec): void => {
    if (node.destroyed) return;
    const nextBackendId = resolveLayoutBackendId(spec);
    if ((node.backendId ?? 0) === nextBackendId) return;

    const oldId = node.id;
    const parent = node.parent;
    const siblingIdx = parent ? parent.children.indexOf(node) : -1;
    const prevGestures = oldId !== NODE_ID_NULL ? activeGestures.get(oldId) : undefined;
    const wasClickable = oldId !== NODE_ID_NULL && activeClickable.has(oldId);

    if (oldId !== NODE_ID_NULL) {
      if (parent && parent.id !== NODE_ID_NULL) removeChild(kernel, parent.id, oldId);
      detachKernelId(oldId);
    }

    const flags = nextBackendId !== 0 ? encodeCreateNodeFlags(nextBackendId) : 0;
    const newId = createNode(kernel, node.opcode, flags);
    node.id = newId;
    node.backendId = nextBackendId;
    nodesById.set(newId, node);

    const saved = appliedProps.get(node);
    if (saved) {
      for (const [k, v] of saved) applyPropToKernel(kernel, newId, node.opcode, k, v);
    }
    if ((node.isText || isTextAggregatingOpcode(node.opcode)) && node.textValue !== undefined) {
      setWidgetStringProp(kernel, newId, node.opcode, 1, node.textValue);
    }
    if (wasClickable) {
      activeClickable.add(newId);
      pendingClickable.set(newId, true);
    }
    if (prevGestures) {
      for (const gType of prevGestures) enableGestureOnNode(node, gType);
    }
    for (const child of node.children) {
      if (child.id !== NODE_ID_NULL && !child.destroyed) appendChild(kernel, newId, child.id);
    }
    if (parent && parent.id !== NODE_ID_NULL) {
      const nextAnchorId = siblingIdx !== -1 ? findNextRealAnchorId(parent.children, siblingIdx + 1) : NODE_ID_NULL;
      if (nextAnchorId !== NODE_ID_NULL) insertBefore(kernel, parent.id, newId, nextAnchorId);
      else appendChild(kernel, parent.id, newId);
    }
    notifyMutate?.(true);
  };

  const setProperty = (node: NsSolidNode, name: string, value: unknown, prev?: unknown): void => {
    if (node.destroyed || name === 'children') return;
    if (name === 'ref') {
      if (typeof value === 'function') (value as (el: NsSolidNode) => void)(node);
      return;
    }
    if (name === 'backend') {
      rebindBackend(node, value as LayoutBackendSpec);
      return;
    }

    if (node.isText && node.id === NODE_ID_NULL) materializeTextNode(node);

    const eventName = parseEventPropName(name);
    if (eventName !== null) {
      const listener = normalizeEventListener(value);
      const gestureType = GESTURE_EVENT_TO_TYPE[eventName];
      if (listener) {
        node.listeners[eventName] = listener;
        if (gestureType !== undefined) enableGestureOnNode(node, gestureType);
      } else {
        delete node.listeners[eventName];
        if (gestureType !== undefined) disableGestureOnNode(node, gestureType);
      }
      if (eventName === 'tap' || eventName === 'click') syncClickable(node);
      return;
    }

    if (name === 'style') {
      let propsMap = appliedProps.get(node);
      if (!propsMap) {
        propsMap = new Map();
        appliedProps.set(node, propsMap);
      }
      const prevStyleVal = prev !== undefined ? prev : propsMap.get('style');
      const nextEntries = collectStyleEntries(value);
      const prevEntries = prevStyleVal ? collectStyleEntries(prevStyleVal) : null;
      let anyLayoutDirty = false;
      let anyEmitted = false;
      if (prevEntries) {
        for (const prevKey of prevEntries.keys()) {
          if (!nextEntries.has(prevKey)) {
            if (resetSingleStyleProp(kernel, node.id, node.opcode, prevKey)) {
              anyEmitted = true;
              if (LAYOUT_AFFECTING_PROPS.has(prevKey)) anyLayoutDirty = true;
            }
          }
        }
      }
      for (const [sk, sv] of nextEntries) {
        if (!prevEntries || !Object.is(prevEntries.get(sk), sv)) {
          if (applyPropToKernel(kernel, node.id, node.opcode, sk, sv)) {
            anyEmitted = true;
            if (LAYOUT_AFFECTING_PROPS.has(sk)) anyLayoutDirty = true;
          }
        }
      }
      propsMap.set('style', value);
      if (anyEmitted) notifyMutate?.(anyLayoutDirty);
      return;
    }

    let propsMap = appliedProps.get(node);
    const hadProp = propsMap?.has(name) ?? false;
    const prevSaved = prev !== undefined ? prev : propsMap?.get(name);
    if (hadProp && Object.is(prevSaved, value)) return;

    if (name === 'textContent' || ((node.isText || isTextAggregatingOpcode(node.opcode)) && name === 'text')) {
      node.textValue = String(value ?? '');
    }

    if (!propsMap) {
      propsMap = new Map();
      appliedProps.set(node, propsMap);
    }
    propsMap.set(name, value);

    if (value === undefined || value === null) {
      const norm = normalizeStyleKey(name);
      if (resetSingleStyleProp(kernel, node.id, node.opcode, norm)) {
        notifyMutate?.(LAYOUT_AFFECTING_PROPS.has(norm));
      }
      return;
    }

    if (applyPropToKernel(kernel, node.id, node.opcode, name, value)) {
      notifyMutate?.(LAYOUT_AFFECTING_PROPS.has(normalizeStyleKey(name)));
    }
  };

  const destroySubtree = (node: NsSolidNode): void => {
    if (node.destroyed) return;
    if (node.children.length > 0) {
      const copy = [...node.children];
      node.children.length = 0;
      for (const child of copy) {
        child.parent = null;
        destroySubtree(child);
      }
    }
    for (const k of Object.keys(node.listeners)) delete node.listeners[k];
    node.destroyed = true;
    node.parent = null;
    if (node.id !== NODE_ID_NULL) detachKernelId(node.id);
  };

  const flushPendingDestroys = (): void => {
    if (pendingDestroy.size === 0) return;
    const toDestroy = [...pendingDestroy];
    pendingDestroy.clear();
    for (const node of toDestroy) {
      if (!node.destroyed && node.parent === null) destroySubtree(node);
    }
  };

  const flushNow = (): number => {
    flushPendingDestroys();
    const drained = flush(kernel);
    flushClickableChanges();
    return drained;
  };

  const renderer: NsSolidRenderer = {
    kernel,

    createElement(tag: string, backend?: LayoutBackendSpec): NsSolidNode {
      const opcode = tagMap[tag] ?? tagMap[tag.toLowerCase()] ?? WidgetOpcode.VIEW;
      const backendId = backend !== undefined ? resolveLayoutBackendId(backend) : 0;
      const flags = backendId !== 0 ? encodeCreateNodeFlags(backendId) : 0;
      const id = createNode(kernel, opcode, flags);
      const node: NsSolidNode = {
        id,
        opcode,
        tag,
        isText: false,
        backendId,
        parent: null,
        children: [],
        listeners: {},
        destroyed: false,
      };
      nodesById.set(id, node);
      solidNodeRendererMap.set(node, renderer);
      notifyMutate?.(true);
      return node;
    },

    createTextNode(value: string): NsSolidNode {
      const str = value === undefined || value === null ? '' : String(value);
      const node: NsSolidNode = {
        id: NODE_ID_NULL,
        opcode: WidgetOpcode.TEXT,
        tag: '#text',
        isText: true,
        parent: null,
        children: [],
        textValue: str,
        listeners: {},
        destroyed: false,
      };
      solidNodeRendererMap.set(node, renderer);
      return node;
    },

    replaceText(textNode: NsSolidNode, value: string): void {
      if (textNode.destroyed) return;
      const str = value === undefined || value === null ? '' : String(value);
      if (textNode.textValue === str) return;
      textNode.textValue = str;

      const parent = textNode.parent;
      if (parent && isTextAggregatingOpcode(parent.opcode)) {
        syncTextElementContent(parent);
        return;
      }

      if (textNode.id !== NODE_ID_NULL) {
        setWidgetStringProp(kernel, textNode.id, WidgetOpcode.TEXT, 1, str);
        notifyMutate?.(false);
        return;
      }

      if (parent && parent.id !== NODE_ID_NULL && str.length > 0) {
        materializeTextNode(textNode);
        if (textNode.id !== NODE_ID_NULL) {
          const idx = parent.children.indexOf(textNode);
          const realAnchorId = idx !== -1 ? findNextRealAnchorId(parent.children, idx + 1) : NODE_ID_NULL;
          if (realAnchorId !== NODE_ID_NULL) insertBefore(kernel, parent.id, textNode.id, realAnchorId);
          else appendChild(kernel, parent.id, textNode.id);
          notifyMutate?.(true);
        }
      }
    },

    setProperty,
    setProp: setProperty,

    insertNode(parent: NsSolidNode, node: NsSolidNode, anchor?: NsSolidNode): void {
      if (parent.destroyed || node.destroyed || parent === node) return;

      pendingDestroy.delete(node);

      if (anchor === node) {
        if (node.parent === parent) return;
        anchor = undefined;
      }

      if (node.parent === parent) {
        const curIdx = parent.children.indexOf(node);
        if (curIdx !== -1) {
          if (anchor) {
            if (parent.children[curIdx + 1] === anchor) return;
          } else if (curIdx === parent.children.length - 1) {
            return;
          }
        }
      }

      const prevParent = node.parent;
      let detachedFromPrev = false;
      if (prevParent) {
        const oldIdx = prevParent.children.indexOf(node);
        if (oldIdx !== -1) prevParent.children.splice(oldIdx, 1);
        if (prevParent !== parent) {
          if (node.isText && node.tag === '#text' && isTextAggregatingOpcode(prevParent.opcode)) {
            syncTextElementContent(prevParent);
          } else if (prevParent.id !== NODE_ID_NULL && node.id !== NODE_ID_NULL) {
            removeChild(kernel, prevParent.id, node.id);
            detachedFromPrev = true;
          }
        }
      }

      node.parent = parent;
      const anchorIdx = anchor ? parent.children.indexOf(anchor) : -1;
      const insertedIdx = anchorIdx !== -1 ? anchorIdx : parent.children.length;
      if (anchorIdx !== -1) parent.children.splice(anchorIdx, 0, node);
      else parent.children.push(node);

      if (node.isText && node.tag === '#text') {
        if (isTextAggregatingOpcode(parent.opcode)) {
          if (node.id !== NODE_ID_NULL) {
            const oldId = node.id;
            node.id = NODE_ID_NULL;
            detachKernelId(oldId);
            detachedFromPrev = true;
          }
          syncTextElementContent(parent);
          if (detachedFromPrev) notifyMutate?.(true);
          return;
        }
        if (node.id === NODE_ID_NULL && (node.textValue ?? '').length === 0) {
          if (detachedFromPrev) notifyMutate?.(true);
          return;
        }
        materializeTextNode(node);
      }

      if (parent.id !== NODE_ID_NULL && node.id !== NODE_ID_NULL) {
        const realAnchorId = findNextRealAnchorId(parent.children, insertedIdx + 1);
        if (realAnchorId !== NODE_ID_NULL) insertBefore(kernel, parent.id, node.id, realAnchorId);
        else appendChild(kernel, parent.id, node.id);
        notifyMutate?.(true);
      } else if (detachedFromPrev) {
        notifyMutate?.(true);
      }
    },

    isTextNode(node: NsSolidNode): boolean {
      return Boolean(node?.isText);
    },

    removeNode(parent: NsSolidNode, node: NsSolidNode): void {
      if (!node || node.destroyed) return;
      if (node.parent !== null && node.parent !== parent) return;
      const idx = parent.children.indexOf(node);
      if (idx !== -1) parent.children.splice(idx, 1);
      node.parent = null;

      if (node.isText && node.tag === '#text' && isTextAggregatingOpcode(parent.opcode)) {
        syncTextElementContent(parent);
        pendingDestroy.add(node);
        return;
      }

      if (parent.id !== NODE_ID_NULL && node.id !== NODE_ID_NULL) {
        removeChild(kernel, parent.id, node.id);
      }
      pendingDestroy.add(node);
      notifyMutate?.(true);
    },

    destroySubtree,

    getParentNode(node: NsSolidNode): NsSolidNode | undefined {
      return node?.parent ?? undefined;
    },

    getFirstChild(node: NsSolidNode): NsSolidNode | undefined {
      return node?.children[0];
    },

    getNextSibling(node: NsSolidNode): NsSolidNode | undefined {
      if (!node?.parent) return undefined;
      const idx = node.parent.children.indexOf(node);
      return idx !== -1 ? node.parent.children[idx + 1] : undefined;
    },

    getNodeById(nodeId: NodeId): NsSolidNode | undefined {
      return nodesById.get(nodeId);
    },

    getActiveNodeCount(): number {
      return nodesById.size;
    },

    dispatchNodeEvent(
      nodeId: NodeId,
      eventName: string,
      event: unknown = { nodeId, eventName },
    ): boolean {
      const node = nodesById.get(nodeId);
      if (!node || node.destroyed || pendingDestroy.has(node)) return false;
      return dispatchNsSolidEvent(node, eventName, event);
    },

    dispatchGestureEvent(event: NsSolidGestureEvent): boolean {
      const eventName = GESTURE_TYPE_TO_EVENT[event.type];
      if (!eventName) return false;
      const node = nodesById.get(event.nodeId as NodeId);
      if (!node || node.destroyed || pendingDestroy.has(node)) return false;
      return dispatchNsSolidEvent(node, eventName, event);
    },

    flushClickableChanges,

    mount(rootNode: NsSolidNode, viewport?: { width: number; height: number }): number {
      setRoot(kernel, rootNode.id);
      if (viewport) computeLayout(kernel, rootNode.id, viewport.width, viewport.height);
      return flushNow();
    },

    flush: flushNow,
  };

  return renderer;
}
