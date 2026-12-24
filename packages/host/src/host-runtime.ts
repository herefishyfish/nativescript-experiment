import {
  NODE_ID_NULL,
  StyleProp,
  StyleUnit,
  createDefaultLayoutEngine,
  createKernel,
  setDefaultLayoutBackend,
  setStyleF32,
  toNodeId,
  type Kernel,
  type LayoutBackendSpec,
  type LayoutEngine,
  type NativeKernelAddon,
  type NodeId,
  type Rect,
} from '@ns-experiment/kernel';
import {
  createAndroidHostBindings,
  type AndroidGlobalBindings,
  type AndroidRuntimeBridge,
} from './protocol.js';
import { parseNativeNodeValue } from './tree-helpers.js';
import {
  initRootNodeStyles,
  runLayoutBenchmark,
  type NsLayoutBenchmarkResult,
} from './host-diagnostics.js';

export {
  attachActivityRootContainer,
  initRootNodeStyles,
  logVerify,
  nowMs,
  readRegisteredBackendNames,
  resolveAndroidRuntime,
  runLayoutBenchmark,
  verifyNativeNapiFlush,
  type NsLayoutBenchmarkResult,
  type RunLayoutBenchmarkOptions,
} from './host-diagnostics.js';

export interface HostViewport {
  width: number;
  height: number;
}

export type AnimationLifecycleEvent = 'start' | 'finish' | 'cancel';

export type AnimationEventListener = (
  animId: number,
  event: AnimationLifecycleEvent,
  nodeId: number,
) => void;

export type NodeValueEventListener = (eventName: string, rawValue: string) => void;

export interface CreateKernelHostRuntimeOptions {
  readonly backend?: LayoutBackendSpec | undefined;
  readonly viewport?: Readonly<{ width: number; height: number }> | undefined;
  readonly androidRuntime?: AndroidRuntimeBridge | null | undefined;
  readonly nativeAddon?: NativeKernelAddon | null | undefined;
  readonly kernel?: Kernel | undefined;
  readonly layout?: LayoutEngine | null | undefined;
  readonly useNativeUiBackend?: boolean | undefined;
  readonly capacity?: number | undefined;
  readonly slabCapacity?: number | undefined;
  readonly extraWidgetOpcodes?: readonly number[] | undefined;
  readonly onAfterFlush?: ((drained: number) => void) | undefined;
  readonly onNodeEvent?: ((nodeId: NodeId, eventName: string, event?: unknown) => boolean) | undefined;
  readonly onAfterNodeValueDispatch?: (() => void) | undefined;
  readonly onViewportResize?: ((width: number, height: number) => number | void) | undefined;
  readonly onAfterBack?: (() => void) | undefined;
  readonly wireAndroidListeners?: boolean | undefined;
}

export interface KernelHostRuntime {
  readonly kernel: Kernel;
  readonly ownsKernel: boolean;
  readonly androidRuntime: AndroidRuntimeBridge | null;
  readonly nativeAddon: NativeKernelAddon | null;
  readonly isNativeNapiBackend: boolean;
  readonly viewport: HostViewport;
  readonly rootId: NodeId;
  readonly destroyed: boolean;
  /** Multi-listener direct value-event registry keyed by `NodeId`. */
  readonly nodeValueListeners: ReadonlyMap<NodeId, ReadonlySet<NodeValueEventListener>>;
  attachRoot(rootId: NodeId): void;
  getRect(nodeId: NodeId): Rect;
  setViewport(width: number, height: number): number;
  dispatchAnimationEvent(eventName: string, nodeId: NodeId | number, rawAnimId: unknown): boolean;
  dispatchNodeValueEvent(nodeId: NodeId | number, eventName: string, rawValue: string): boolean;
  registerNodeValueListener(nodeId: NodeId | number, listener: NodeValueEventListener): () => void;
  registerAnimationEventListener(listener: AnimationEventListener): () => void;
  setBackHandler(handler: (() => void) | null): void;
  triggerBack(): boolean;
  /** Returns true when running on Android with native `"ns/FragmentHost"` support. */
  getFragmentHostSupport(): boolean;
  /** Computes and applies layout for a Fragment-hosted page subtree root at `(widthDp, heightDp)`. */
  layoutSubtreeRoot(nodeId: NodeId | number, widthDp: number, heightDp: number): void;
  registerAfterFlush(hook: (drained: number) => void): () => void;
  notifyAfterFlush(drained: number): void;
  registerViewportListener(hook: (width: number, height: number) => void): () => void;
  runLayoutBenchmark(nodeCount: number): NsLayoutBenchmarkResult;
  destroy(): void;
}

function parseAnimEventKind(eventName: string): AnimationLifecycleEvent | null {
  if (eventName === 'anim:start') return 'start';
  if (eventName === 'anim:finish') return 'finish';
  if (eventName === 'anim:cancel') return 'cancel';
  return null;
}

/**
 * Returns `true` when the given host runtime or `AndroidRuntimeBridge` supports native
 * AndroidX Fragment navigation (`"ns/FragmentHost"`).
 */
export function getFragmentHostSupport(
  runtime: Pick<KernelHostRuntime, 'getFragmentHostSupport'> | AndroidRuntimeBridge | null | undefined,
): boolean {
  if (!runtime) return false;
  if ('getFragmentHostSupport' in runtime && typeof runtime.getFragmentHostSupport === 'function') {
    return runtime.getFragmentHostSupport();
  }
  if ('hasFragmentHostSupport' in runtime && typeof runtime.hasFragmentHostSupport === 'function') {
    return Boolean(runtime.hasFragmentHostSupport());
  }
  return false;
}

/**
 * Creates the framework-agnostic kernel host runtime shared by Angular, Vue,
 * Solid, React, and XML adapters.
 */
export function createKernelHostRuntime(
  options: CreateKernelHostRuntimeOptions = {},
): KernelHostRuntime {
  const g = globalThis as unknown as AndroidGlobalBindings;
  const androidRuntime = options.androidRuntime ?? null;
  const nativeAddon = options.nativeAddon ?? g.__nsExperimentNativeKernel ?? null;

  if (options.backend !== undefined) {
    setDefaultLayoutBackend(options.backend, androidRuntime);
  }

  const initialWidth =
    options.viewport?.width ??
    (androidRuntime?.getViewportWidthDp && androidRuntime.getViewportWidthDp() > 0
      ? androidRuntime.getViewportWidthDp()
      : 393);
  const initialHeight =
    options.viewport?.height ??
    (androidRuntime?.getViewportHeightDp && androidRuntime.getViewportHeightDp() > 0
      ? androidRuntime.getViewportHeightDp()
      : 800);

  const viewport: HostViewport = {
    width: Math.round(initialWidth),
    height: Math.round(initialHeight),
  };

  const shouldUseNativeUi =
    !options.kernel &&
    nativeAddon !== null &&
    (options.useNativeUiBackend ??
      (typeof nativeAddon.ns_kernel_create_ui === 'function' || androidRuntime !== null));

  const ownsKernel = !options.kernel;
  let kernel: Kernel;
  if (options.kernel) {
    kernel = options.kernel;
  } else if (shouldUseNativeUi && nativeAddon) {
    kernel = createKernel({
      nativeAddon,
      useNativeUiBackend: true,
      capacity: options.capacity ?? 8192,
      slabCapacity: options.slabCapacity ?? 256 * 1024,
    });
  } else {
    const bindings = androidRuntime
      ? createAndroidHostBindings(androidRuntime, options.extraWidgetOpcodes)
      : null;
    kernel = createKernel({
      layout: options.layout !== undefined ? options.layout : createDefaultLayoutEngine(),
      host: bindings?.host,
      widgets: bindings?.widgets,
      capacity: options.capacity ?? 8192,
      slabCapacity: options.slabCapacity ?? 256 * 1024,
    });
  }

  const isNativeNapiBackend = kernel.backend.kind === 'napi';
  const afterFlushHooks = new Set<(drained: number) => void>();
  const viewportHooks = new Set<(width: number, height: number) => void>();
  const nodeValueListeners = new Map<NodeId, Set<NodeValueEventListener>>();
  const animEventListeners = new Set<AnimationEventListener>();

  let rootId: NodeId = NODE_ID_NULL;
  let currentBackHandler: (() => void) | null = null;
  let destroyed = false;

  const runtime: KernelHostRuntime = {
    kernel,
    ownsKernel,
    androidRuntime,
    nativeAddon,
    isNativeNapiBackend,
    viewport,
    nodeValueListeners,

    get rootId(): NodeId {
      return rootId;
    },

    get destroyed(): boolean {
      return destroyed;
    },

    attachRoot(id: NodeId): void {
      rootId = id;
      initRootNodeStyles(kernel, id, viewport);
      if (androidRuntime && !isNativeNapiBackend) {
        androidRuntime.setRootNodeId(id);
      }
    },

    getRect(nodeId: NodeId): Rect {
      return kernel.getBoundingClientRect(nodeId);
    },

    setViewport(width: number, height: number): number {
      if (destroyed) return 0;
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      if (w === viewport.width && h === viewport.height) return 0;
      viewport.width = w;
      viewport.height = h;
      if (rootId !== NODE_ID_NULL) {
        setStyleF32(kernel, rootId, StyleProp.WIDTH, w, StyleUnit.POINTS);
        setStyleF32(kernel, rootId, StyleProp.HEIGHT, h, StyleUnit.POINTS);
      }
      for (const hook of [...viewportHooks]) hook(w, h);
      const resizedDrained = options.onViewportResize?.(w, h);
      return typeof resizedDrained === 'number' ? resizedDrained : 0;
    },

    dispatchAnimationEvent(eventName: string, nodeId: NodeId | number, rawAnimId: unknown): boolean {
      if (destroyed) return false;
      const kind = parseAnimEventKind(eventName);
      if (!kind) return false;
      const animId =
        typeof rawAnimId === 'number' || typeof rawAnimId === 'string'
          ? Number(rawAnimId)
          : rawAnimId && typeof rawAnimId === 'object' && 'value' in rawAnimId
            ? Number((rawAnimId as { value?: unknown }).value)
            : Number.NaN;
      if (Number.isInteger(animId) && animId > 0 && animEventListeners.size > 0) {
        for (const fn of [...animEventListeners]) fn(animId, kind, Number(nodeId));
        return true;
      }
      return false;
    },

    dispatchNodeValueEvent(nodeId: NodeId | number, eventName: string, rawValue: string): boolean {
      if (destroyed) return false;
      if (parseAnimEventKind(eventName) !== null) {
        return runtime.dispatchAnimationEvent(eventName, nodeId, rawValue);
      }
      const id = toNodeId(Number(nodeId));
      const direct = nodeValueListeners.get(id);
      if (direct && direct.size > 0) {
        for (const fn of [...direct]) fn(eventName, rawValue);
        options.onAfterNodeValueDispatch?.();
        return true;
      }
      if (!options.onNodeEvent) return false;
      const parsedValue = parseNativeNodeValue(eventName, rawValue);
      return options.onNodeEvent(id, eventName, {
        nodeId: Number(id),
        eventName,
        value: parsedValue,
        text: rawValue,
        target: { value: parsedValue },
      });
    },

    registerNodeValueListener(
      nodeId: NodeId | number,
      listener: NodeValueEventListener,
    ): () => void {
      const id = toNodeId(Number(nodeId));
      let bucket = nodeValueListeners.get(id);
      if (!bucket) {
        bucket = new Set();
        nodeValueListeners.set(id, bucket);
      }
      bucket.add(listener);
      return () => {
        bucket?.delete(listener);
        if (bucket && bucket.size === 0) nodeValueListeners.delete(id);
      };
    },

    registerAnimationEventListener(listener: AnimationEventListener): () => void {
      animEventListeners.add(listener);
      return () => {
        animEventListeners.delete(listener);
      };
    },

    setBackHandler(handler: (() => void) | null): void {
      currentBackHandler = handler;
      if (!androidRuntime?.setBackPressListener) return;
      if (!handler) {
        androidRuntime.setBackPressListener(null);
        return;
      }
      const invokeBack = (): void => {
        const fn = currentBackHandler;
        if (!fn) return;
        fn();
        options.onAfterBack?.();
      };
      const JavaRunnable = g.java?.lang?.Runnable;
      const runnable = JavaRunnable ? new JavaRunnable({ run: invokeBack }) : { run: invokeBack };
      androidRuntime.setBackPressListener(runnable);
    },

    triggerBack(): boolean {
      if (destroyed || !currentBackHandler) return false;
      currentBackHandler();
      options.onAfterBack?.();
      return true;
    },

    getFragmentHostSupport(): boolean {
      if (destroyed || !androidRuntime) return false;
      if (typeof androidRuntime.hasFragmentHostSupport === 'function') {
        return Boolean(androidRuntime.hasFragmentHostSupport());
      }
      return false;
    },

    layoutSubtreeRoot(nodeId: NodeId | number, widthDp: number, heightDp: number): void {
      if (destroyed) return;
      androidRuntime?.layoutSubtreeRoot?.(Number(nodeId), widthDp, heightDp);
    },

    registerAfterFlush(hook: (drained: number) => void): () => void {
      afterFlushHooks.add(hook);
      return () => {
        afterFlushHooks.delete(hook);
      };
    },

    notifyAfterFlush(drained: number): void {
      for (const hook of [...afterFlushHooks]) hook(drained);
      options.onAfterFlush?.(drained);
    },

    registerViewportListener(hook: (width: number, height: number) => void): () => void {
      viewportHooks.add(hook);
      return () => {
        viewportHooks.delete(hook);
      };
    },

    runLayoutBenchmark(nodeCount: number): NsLayoutBenchmarkResult {
      return runLayoutBenchmark({
        nodeCount,
        viewport,
        nativeAddon,
        layout: options.layout,
        isNativeUiBackend: isNativeNapiBackend,
      });
    },

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      currentBackHandler = null;
      androidRuntime?.setBackPressListener?.(null);
      androidRuntime?.setUiEventListener?.(null);
      androidRuntime?.setViewportListener?.(null);
      afterFlushHooks.clear();
      viewportHooks.clear();
      nodeValueListeners.clear();
      animEventListeners.clear();
      if (ownsKernel) kernel.destroy();
    },
  };

  if (androidRuntime && options.wireAndroidListeners !== false) {
    const uiImpl = {
      onNodeEvent(nodeId: number, eventName: string): void {
        if (destroyed) return;
        options.onNodeEvent?.(toNodeId(nodeId), eventName, { nodeId, eventName });
      },
      onNodeValueEvent(nodeId: number, eventName: string, rawValue: string): void {
        runtime.dispatchNodeValueEvent(toNodeId(nodeId), eventName, rawValue);
      },
    };
    const UiListenerCtor = g.org?.nativescript?.experiment?.NsUiEventListener;
    androidRuntime.setUiEventListener?.(UiListenerCtor ? new UiListenerCtor(uiImpl) : uiImpl);

    const vpImpl = {
      onViewportChanged(widthDp: number, heightDp: number): void {
        if (widthDp > 0 && heightDp > 0) runtime.setViewport(widthDp, heightDp);
      },
    };
    const VpListenerCtor = g.org?.nativescript?.experiment?.NsViewportListener;
    androidRuntime.setViewportListener?.(VpListenerCtor ? new VpListenerCtor(vpImpl) : vpImpl);
  }

  return runtime;
}
