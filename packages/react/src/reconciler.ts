import { ensureReactTimers } from './ensure-timers.js';
import { createContext, type ReactNode } from 'react';
import ReactReconciler from 'react-reconciler';
import {
  ConcurrentRoot,
  DefaultEventPriority,
  LegacyRoot,
  NoEventPriority,
} from 'react-reconciler/constants.js';
import {
  VISIBILITY_MAP,
  flushClickableChanges as flushHostClickableChanges,
  isTextAggregatingOpcode,
  normalizeStyleKey,
  nowMs,
  resetSingleStyleProp as resetHostSingleStyleProp,
  syncClickableState as syncHostClickableState,
} from '@ns-experiment/host';
import {
  HostVisibility,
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
  setHostVisibility,
  setRoot,
  setStyleI32,
  setWidgetStringProp,
  type Kernel,
  type LayoutBackendSpec,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  TAG_OPCODES,
  applyReactProp,
  diffStyleObjects,
  extractDirectTextChildren,
  hasExplicitPosition,
  isDirectTextChildren,
  isEventHandlerPropKey,
  isInteractiveClickable,
  type NsReactContainer,
  type NsReactHostConfig,
  type NsReactHostConfigOptions,
  type NsReactInstance,
  type NsReactRoot,
  type NsReactRootOptions,
  type NsReactTimeoutHandle,
  type NsReactUpdatePayload,
  type StyleDiffPayload,
} from './host-props.js';
import { LegacyLayoutKind, applyLegacyContainerDefaults } from './legacy.js';

ensureReactTimers();

export {
  TAG_OPCODES,
  type NsReactContainer,
  type NsReactHostConfig,
  type NsReactHostConfigOptions,
  type NsReactInstance,
  type NsReactRoot,
  type NsReactRootOptions,
  type NsReactTimeoutHandle,
  type NsReactUpdatePayload,
};

/**
 * Creates a React 19 Custom Reconciler (`react-reconciler@0.34.x`) mutation host config
 * backed directly by `@ns-experiment/kernel` SAB intrinsics with zero browser DOM dependencies.
 */
export function createNsReactHostConfig(
  kernel: Kernel,
  options: NsReactHostConfigOptions = {},
): NsReactHostConfig {
  ensureReactTimers();

  if (options.backend !== undefined) setDefaultLayoutBackend(options.backend);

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

  const resolveTagOpcode = (type: string): number =>
    tagMap[type] ?? tagMap[type.toLowerCase()] ?? WidgetOpcode.VIEW;

  const syncClickableState = (instance: NsReactInstance): void => {
    syncHostClickableState(
      instance.id,
      isInteractiveClickable(instance.props),
      activeClickable,
      pendingClickable,
      destroyedIds.has(instance.id),
    );
  };

  const flushClickableChanges = (): void => {
    flushHostClickableChanges(pendingClickable, nodesById, options.onNodeClickableChange);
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

  const shouldSetTextContent = (type: string, props: Record<string, unknown>): boolean =>
    isTextAggregatingOpcode(resolveTagOpcode(type)) && isDirectTextChildren(props['children']);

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
      props,
    };
    nodesById.set(id, instance);

    const legacyKind = applyLegacyContainerDefaults(kernel, id, type);
    if (legacyKind === LegacyLayoutKind.ABSOLUTE) absoluteLayoutNodes.add(instance);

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
    if (!force && kernel.ring.available === 0 && pendingClickable.size === 0) return 0;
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
    if (eventName === 'tap') handlerNames.push('onTap', 'onClick', 'tap');
    else if (eventName === 'click') handlerNames.push('onClick', 'onTap', 'tap');
    else if (eventName === 'textChange') handlerNames.push('onTextChange', 'onInput');
    else if (eventName === 'input') handlerNames.push('onInput', 'onTextChange');
    else if (eventName === 'returnPress') handlerNames.push('onReturnPress');
    else if (eventName === 'checkedChange') handlerNames.push('onCheckedChange');
    else if (eventName === 'valueChange') handlerNames.push('onValueChange');
    else if (eventName.length > 0) {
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
        if (styleDiff) changes.push(['__styleDiff', styleDiff]);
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
        if (styleDiff) changes.push(['__styleDiff', styleDiff]);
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
      if (prevText !== nextText) changes.push(['text', nextText]);
    }
    if (hasEventClosureUpdate && changes.length === 0) changes.push(['__eventsOnly', true]);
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
      if (id !== -1) clearTimeout(id as ReturnType<typeof setTimeout>);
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
    getPublicInstance: (instance: NsReactInstance) => instance,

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
    appendInitialChild: attachChild,
    appendChild: attachChild,
    appendChildToContainer(container, child) {
      attachChild(container.root, child);
    },
    insertBefore: attachChild,
    insertInContainerBefore(container, child, beforeChild) {
      attachChild(container.root, child, beforeChild);
    },
    removeChild: detachAndDestroy,
    removeChildFromContainer(container, child) {
      detachAndDestroy(container.root, child);
    },

    clearContainer(container: NsReactContainer): void {
      while (container.root.children.length > 0) {
        const child = container.root.children[container.root.children.length - 1]!;
        detachAndDestroy(container.root, child);
      }
    },

    detachDeletedInstance: destroySubtree,
    diffProps,

    commitUpdate(instance, type, prevProps, nextProps) {
      instance.props = nextProps;
      const updatePayload = diffProps(type, prevProps, nextProps);
      if (updatePayload) {
        for (const [k, v] of updatePayload) {
          if (k === '__eventsOnly') continue;
          if (k === '__styleDiff') {
            const diff = v as StyleDiffPayload;
            for (const removedKey of diff.removed) {
              resetHostSingleStyleProp(
                kernel,
                instance.id,
                instance.opcode,
                normalizeStyleKey(removedKey),
              );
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

    commitMount() {},

    hideInstance(instance: NsReactInstance): void {
      setHostVisibility(kernel, instance.id, HostVisibility.HIDDEN);
    },

    unhideInstance(instance: NsReactInstance, props: Record<string, unknown>): void {
      const vis =
        props['visibility'] !== undefined
          ? typeof props['visibility'] === 'number'
            ? (props['visibility'] as HostVisibility)
            : (VISIBILITY_MAP[String(props['visibility']).trim().toLowerCase()] ?? HostVisibility.VISIBLE)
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
    resetAfterCommit: (container) => flushKernelWithTelemetry(container),
    finalizeInitialChildren: () => false,
    preparePortalMount() {},
    beforeActiveInstanceBlur() {},
    afterActiveInstanceBlur() {},
    prepareScopeUpdate() {},
    getInstanceFromScope: () => null,
    getInstanceFromNode: () => null,

    getNodeById: (nodeId: NodeId) => nodesById.get(nodeId),
    getActiveNodeCount: () => nodesById.size,
    flushClickableChanges,
    dispatchNodeEvent,

    createElement: createInstance,
    createTextNode: createTextInstance,
    insertNode: attachChild,
    removeNode: detachAndDestroy,
    setProp(instance, name, value) {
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
