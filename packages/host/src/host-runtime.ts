import {
  NODE_ID_NULL,
  StyleProp,
  StyleUnit,
  createDefaultLayoutEngine,
  createKernel,
  setDefaultLayoutBackend,
  setStyleF32,
  syncWireRegistry as syncKernelWireRegistry,
  toNodeId,
  type CommandRingBuffer,
  type Kernel,
  type KernelBackend,
  type LayoutBackendSpec,
  type LayoutEngine,
  type NativeKernelAddon,
  type NodeId,
  type Rect,
  type WireRegistryHandshake,
} from '@ns-experiment/kernel';
import {
  createAndroidHostBindings,
  type AndroidGlobalBindings,
  type AndroidRuntimeBridge,
  type HostPlatform,
  type PlatformHostCapabilities,
  type PlatformHostDriver,
  type PlatformHostUiEvent,
  type PlatformHostViewport,
} from './protocol.js';
import { parseNativeNodeValue } from './tree-helpers.js';
import {
  attachActivityRootContainer,
  initRootNodeStyles,
  readRegisteredBackendNames,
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

export type {
  HostPlatform,
  PlatformHostCapabilities,
  PlatformHostDriver,
  PlatformHostUiEvent,
  PlatformHostViewport,
} from './protocol.js';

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

export interface AndroidPlatformDriverOptions {
  readonly nativeAddon?: NativeKernelAddon | null | undefined;
}

const ZERO_RECT: Rect = Object.freeze({ x: 0, y: 0, width: 0, height: 0 });

function parseAnimEventKind(eventName: string): AnimationLifecycleEvent | null {
  if (eventName === 'anim:start') return 'start';
  if (eventName === 'anim:finish') return 'finish';
  if (eventName === 'anim:cancel') return 'cancel';
  return null;
}

/**
 * Adapts an Android `NsAndroidRuntime` (`AndroidRuntimeBridge`) into the canonical
 * platform-agnostic `PlatformHostDriver` contract so all existing Android callers keep
 * working with zero regressions while frameworks target `PlatformHostDriver` uniformly.
 */
export function createAndroidPlatformDriver(
  androidRuntime: AndroidRuntimeBridge,
  options: AndroidPlatformDriverOptions = {},
): PlatformHostDriver {
  const g = globalThis as unknown as AndroidGlobalBindings;
  const nativeAddon = options.nativeAddon ?? g.__nsExperimentNativeKernel ?? null;

  const uiListeners = new Set<(event: PlatformHostUiEvent) => void>();
  const valueListeners = new Set<(nodeId: number, eventName: string, rawValue: string) => void>();
  const animListeners = new Set<(eventName: string, nodeId: number, rawAnimId: unknown) => void>();
  const vpListeners = new Set<(width: number, height: number) => void>();

  let uiWired = false;
  let vpWired = false;

  const ensureUiListener = (): void => {
    if (uiWired || !androidRuntime.setUiEventListener) return;
    uiWired = true;
    const uiImpl = {
      onNodeEvent(nodeId: number, eventName: string): void {
        const ev: PlatformHostUiEvent = { nodeId, eventName };
        for (const fn of [...uiListeners]) fn(ev);
      },
      onNodeValueEvent(nodeId: number, eventName: string, rawValue: string): void {
        if (parseAnimEventKind(eventName) !== null && animListeners.size > 0) {
          for (const fn of [...animListeners]) fn(eventName, nodeId, rawValue);
          return;
        }
        for (const fn of [...valueListeners]) fn(nodeId, eventName, rawValue);
      },
    };
    const UiListenerCtor = g.org?.nativescript?.experiment?.NsUiEventListener;
    androidRuntime.setUiEventListener(UiListenerCtor ? new UiListenerCtor(uiImpl) : uiImpl);
  };

  const maybeReleaseUiListener = (): void => {
    if (!uiWired) return;
    if (uiListeners.size === 0 && valueListeners.size === 0 && animListeners.size === 0) {
      uiWired = false;
      androidRuntime.setUiEventListener?.(null);
    }
  };

  const ensureVpListener = (): void => {
    if (vpWired || !androidRuntime.setViewportListener) return;
    vpWired = true;
    const vpImpl = {
      onViewportChanged(widthDp: number, heightDp: number): void {
        if (widthDp > 0 && heightDp > 0) {
          for (const fn of [...vpListeners]) fn(widthDp, heightDp);
        }
      },
    };
    const VpListenerCtor = g.org?.nativescript?.experiment?.NsViewportListener;
    androidRuntime.setViewportListener(VpListenerCtor ? new VpListenerCtor(vpImpl) : vpImpl);
  };

  const maybeReleaseVpListener = (): void => {
    if (!vpWired) return;
    if (vpListeners.size === 0) {
      vpWired = false;
      androidRuntime.setViewportListener?.(null);
    }
  };

  const capabilities: PlatformHostCapabilities = {
    get fragmentHost(): boolean {
      return typeof androidRuntime.hasFragmentHostSupport === 'function'
        ? Boolean(androidRuntime.hasFragmentHostSupport())
        : false;
    },
    attachRootContainer(activity: unknown): void {
      attachActivityRootContainer(androidRuntime, activity);
    },
    layoutSubtreeRoot(nodeId: number, widthDp: number, heightDp: number): void {
      androidRuntime.layoutSubtreeRoot?.(nodeId, widthDp, heightDp);
    },
    getNativeView(nodeId: number): unknown | null {
      return androidRuntime.getNativeView?.(nodeId) ?? null;
    },
    getNativeViewClass(nodeId: number): string | null {
      const view = androidRuntime.getNativeView?.(nodeId) as
        | { getClass?: () => { getName?: () => string; getSimpleName?: () => string } }
        | null
        | undefined;
      if (!view || typeof view.getClass !== 'function') return null;
      const cls = view.getClass();
      return cls?.getName?.() ?? cls?.getSimpleName?.() ?? null;
    },
  };

  return {
    platform: 'android',
    androidRuntime,
    nativeAddon,
    capabilities,

    createHostBindings(extraWidgetOpcodes?: readonly number[]) {
      return createAndroidHostBindings(androidRuntime, extraWidgetOpcodes);
    },

    getViewport(): PlatformHostViewport | null {
      const w = androidRuntime.getViewportWidthDp?.() ?? 0;
      const h = androidRuntime.getViewportHeightDp?.() ?? 0;
      if (w > 0 && h > 0) return { width: w, height: h };
      return null;
    },

    onViewportChange(listener: (width: number, height: number) => void): () => void {
      vpListeners.add(listener);
      ensureVpListener();
      return () => {
        vpListeners.delete(listener);
        maybeReleaseVpListener();
      };
    },

    setRootNodeId(rootId: number): void {
      androidRuntime.setRootNodeId(rootId);
    },

    setNodeClickable(nodeId: number, clickable: boolean): void {
      androidRuntime.setNodeClickable?.(nodeId, clickable);
    },

    onUiEvent(listener: (event: PlatformHostUiEvent) => void): () => void {
      uiListeners.add(listener);
      ensureUiListener();
      return () => {
        uiListeners.delete(listener);
        maybeReleaseUiListener();
      };
    },

    onNodeValueEvent(
      listener: (nodeId: number, eventName: string, rawValue: string) => void,
    ): () => void {
      valueListeners.add(listener);
      ensureUiListener();
      return () => {
        valueListeners.delete(listener);
        maybeReleaseUiListener();
      };
    },

    onAnimationEvent(
      listener: (eventName: string, nodeId: number, rawAnimId: unknown) => void,
    ): () => void {
      animListeners.add(listener);
      ensureUiListener();
      return () => {
        animListeners.delete(listener);
        maybeReleaseUiListener();
      };
    },

    setBackPressHandler(handler: (() => void) | null): void {
      if (!androidRuntime.setBackPressListener) return;
      if (!handler) {
        androidRuntime.setBackPressListener(null);
        return;
      }
      const JavaRunnable = g.java?.lang?.Runnable;
      const runnable = JavaRunnable ? new JavaRunnable({ run: handler }) : { run: handler };
      androidRuntime.setBackPressListener(runnable);
    },

    getWireRegistryJson(): string | null {
      return androidRuntime.getWireRegistryJson?.() ?? null;
    },

    syncWireRegistry(): WireRegistryHandshake | null {
      const json = androidRuntime.getWireRegistryJson?.();
      if (typeof json === 'string' && json.length > 0) {
        return syncKernelWireRegistry(json);
      }
      return syncKernelWireRegistry();
    },

    setDefaultBackend(backendId: number): void {
      androidRuntime.setDefaultBackend?.(backendId);
    },

    getDefaultBackendId(): number {
      return androidRuntime.getDefaultBackendId?.() ?? 0;
    },

    getRegisteredBackendNames(): readonly string[] {
      return readRegisteredBackendNames(androidRuntime);
    },

    installNapiBindings(): boolean {
      return androidRuntime.installNapiBindings();
    },

    verifyRenderedTree(): boolean {
      return androidRuntime.verifyRenderedTree();
    },

    emitVerificationLog(tag?: string): void {
      androidRuntime.emitVerificationLog(tag);
    },

    destroy(): void {
      uiListeners.clear();
      valueListeners.clear();
      animListeners.clear();
      vpListeners.clear();
      uiWired = false;
      vpWired = false;
      androidRuntime.setBackPressListener?.(null);
      androidRuntime.setUiEventListener?.(null);
      androidRuntime.setViewportListener?.(null);
    },
  };
}

/**
 * Wraps a `PlatformHostDriver` that exposes direct SAB `flushRing()` into a `KernelBackend`
 * so `Kernel` flushes commands straight to the native platform host with zero JS tree diffing.
 */
function createDriverRingBackend(driver: PlatformHostDriver): KernelBackend {
  let destroyed = false;
  return {
    kind: 'napi',
    flush(ring: CommandRingBuffer): number {
      if (destroyed || !driver.flushRing) return 0;
      if (ring.available === 0) return 0;
      return driver.flushRing(ring.bytes);
    },
    getBoundingClientRect(nodeId: NodeId): Rect {
      if (destroyed || nodeId === NODE_ID_NULL) return ZERO_RECT;
      return driver.getBoundingClientRect?.(Number(nodeId)) ?? ZERO_RECT;
    },
    destroy(): void {
      destroyed = true;
    },
  };
}

export interface CreateKernelHostRuntimeOptions {
  readonly driver?: PlatformHostDriver | null | undefined;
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
  readonly wireDriverListeners?: boolean | undefined;
}

export interface KernelHostRuntime {
  readonly kernel: Kernel;
  readonly ownsKernel: boolean;
  readonly driver: PlatformHostDriver | null;
  readonly platform: HostPlatform;
  readonly capabilities: PlatformHostCapabilities;
  readonly androidRuntime: AndroidRuntimeBridge | null;
  readonly nativeAddon: NativeKernelAddon | null;
  readonly isNativeNapiBackend: boolean;
  readonly viewport: HostViewport;
  readonly rootId: NodeId;
  readonly destroyed: boolean;
  /** Multi-listener direct value-event registry keyed by `NodeId`. */
  readonly nodeValueListeners: ReadonlyMap<NodeId, ReadonlySet<NodeValueEventListener>>;
  attachRoot(rootId: NodeId): void;
  attachRootContainer(container: unknown): void;
  setNodeClickable(nodeId: NodeId | number, clickable: boolean): void;
  getRect(nodeId: NodeId): Rect;
  getNativeViewClass(nodeId: NodeId | number): string | null;
  setViewport(width: number, height: number): number;
  dispatchAnimationEvent(eventName: string, nodeId: NodeId | number, rawAnimId: unknown): boolean;
  dispatchNodeValueEvent(nodeId: NodeId | number, eventName: string, rawValue: string): boolean;
  registerNodeValueListener(nodeId: NodeId | number, listener: NodeValueEventListener): () => void;
  registerAnimationEventListener(listener: AnimationEventListener): () => void;
  setBackHandler(handler: (() => void) | null): void;
  triggerBack(): boolean;
  syncWireRegistry(): WireRegistryHandshake | null;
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

/**
 * Returns `true` when the given host runtime, `PlatformHostDriver`, or `AndroidRuntimeBridge`
 * supports native AndroidX Fragment navigation (`"ns/FragmentHost"`).
 */
export function getFragmentHostSupport(
  runtime:
    | Pick<KernelHostRuntime, 'getFragmentHostSupport'>
    | Pick<PlatformHostDriver, 'capabilities'>
    | AndroidRuntimeBridge
    | null
    | undefined,
): boolean {
  if (!runtime) return false;
  if ('getFragmentHostSupport' in runtime && typeof runtime.getFragmentHostSupport === 'function') {
    return runtime.getFragmentHostSupport();
  }
  if ('capabilities' in runtime && runtime.capabilities) {
    return Boolean(runtime.capabilities.fragmentHost);
  }
  if ('hasFragmentHostSupport' in runtime && typeof runtime.hasFragmentHostSupport === 'function') {
    return Boolean(runtime.hasFragmentHostSupport());
  }
  return false;
}

/**
 * Creates the framework-agnostic kernel host runtime shared by Angular, Vue,
 * Solid, React, and XML adapters across Android, Windows, Linux, and headless Node.
 */
export function createKernelHostRuntime(
  options: CreateKernelHostRuntimeOptions = {},
): KernelHostRuntime {
  const g = globalThis as unknown as AndroidGlobalBindings;
  const driver: PlatformHostDriver | null =
    options.driver ??
    (options.androidRuntime
      ? createAndroidPlatformDriver(options.androidRuntime, { nativeAddon: options.nativeAddon })
      : null);
  const ownsDriver = !options.driver && driver !== null;
  const androidRuntime: AndroidRuntimeBridge | null =
    options.androidRuntime ?? driver?.androidRuntime ?? null;
  const nativeAddon: NativeKernelAddon | null =
    options.nativeAddon ?? driver?.nativeAddon ?? g.__nsExperimentNativeKernel ?? null;
  const platform: HostPlatform = driver?.platform ?? 'headless';
  const capabilities: PlatformHostCapabilities = driver?.capabilities ?? {};

  if (options.backend !== undefined) {
    const backendId = setDefaultLayoutBackend(options.backend, androidRuntime);
    if (driver?.setDefaultBackend && (!androidRuntime || driver.androidRuntime !== androidRuntime)) {
      driver.setDefaultBackend(backendId);
    }
  }

  const driverViewport = driver?.getViewport() ?? null;
  const initialWidth =
    options.viewport?.width ??
    (driverViewport && driverViewport.width > 0 ? driverViewport.width : 393);
  const initialHeight =
    options.viewport?.height ??
    (driverViewport && driverViewport.height > 0 ? driverViewport.height : 800);

  const viewport: HostViewport = {
    width: Math.round(initialWidth),
    height: Math.round(initialHeight),
  };

  const shouldUseNativeUi =
    !options.kernel &&
    !driver?.flushRing &&
    nativeAddon !== null &&
    (options.useNativeUiBackend ??
      (typeof nativeAddon.ns_kernel_create_ui === 'function' || androidRuntime !== null));

  const ownsKernel = !options.kernel;
  let kernel: Kernel;
  if (options.kernel) {
    kernel = options.kernel;
  } else if (driver?.flushRing) {
    kernel = createKernel({
      backend: createDriverRingBackend(driver),
      capacity: options.capacity ?? 8192,
      slabCapacity: options.slabCapacity ?? 256 * 1024,
    });
  } else if (shouldUseNativeUi && nativeAddon) {
    kernel = createKernel({
      nativeAddon,
      useNativeUiBackend: true,
      capacity: options.capacity ?? 8192,
      slabCapacity: options.slabCapacity ?? 256 * 1024,
    });
  } else {
    const bindings = driver?.createHostBindings
      ? driver.createHostBindings(options.extraWidgetOpcodes)
      : androidRuntime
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
  const driverUnsubs: Array<() => void> = [];

  let rootId: NodeId = NODE_ID_NULL;
  let currentBackHandler: (() => void) | null = null;
  let destroyed = false;

  const runtime: KernelHostRuntime = {
    kernel,
    ownsKernel,
    driver,
    platform,
    capabilities,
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
      if (driver && !(platform === 'android' && isNativeNapiBackend)) {
        driver.setRootNodeId?.(Number(id));
      }
    },

    attachRootContainer(container: unknown): void {
      if (destroyed) return;
      driver?.capabilities?.attachRootContainer?.(container);
    },

    setNodeClickable(nodeId: NodeId | number, clickable: boolean): void {
      if (destroyed) return;
      driver?.setNodeClickable?.(Number(nodeId), clickable);
    },

    getRect(nodeId: NodeId): Rect {
      return kernel.getBoundingClientRect(nodeId);
    },

    getNativeViewClass(nodeId: NodeId | number): string | null {
      if (destroyed) return null;
      return driver?.capabilities?.getNativeViewClass?.(Number(nodeId)) ?? null;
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
      if (!driver?.setBackPressHandler) return;
      if (!handler) {
        driver.setBackPressHandler(null);
        return;
      }
      driver.setBackPressHandler(() => {
        const fn = currentBackHandler;
        if (!fn) return;
        fn();
        options.onAfterBack?.();
      });
    },

    triggerBack(): boolean {
      if (destroyed || !currentBackHandler) return false;
      currentBackHandler();
      options.onAfterBack?.();
      return true;
    },

    syncWireRegistry(): WireRegistryHandshake | null {
      if (destroyed) return null;
      if (driver?.syncWireRegistry) {
        return driver.syncWireRegistry();
      }
      const json = driver?.getWireRegistryJson?.();
      if (typeof json === 'string' && json.length > 0) {
        return syncKernelWireRegistry(json);
      }
      return syncKernelWireRegistry();
    },

    getFragmentHostSupport(): boolean {
      if (destroyed || !driver?.capabilities) return false;
      return Boolean(driver.capabilities.fragmentHost);
    },

    layoutSubtreeRoot(nodeId: NodeId | number, widthDp: number, heightDp: number): void {
      if (destroyed) return;
      driver?.capabilities?.layoutSubtreeRoot?.(Number(nodeId), widthDp, heightDp);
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
      while (driverUnsubs.length > 0) {
        driverUnsubs.pop()!();
      }
      driver?.setBackPressHandler?.(null);
      if (ownsDriver) {
        driver?.destroy?.();
      }
      afterFlushHooks.clear();
      viewportHooks.clear();
      nodeValueListeners.clear();
      animEventListeners.clear();
      if (ownsKernel) kernel.destroy();
    },
  };

  const shouldWireListeners =
    driver !== null &&
    options.wireDriverListeners !== false &&
    options.wireAndroidListeners !== false;

  if (shouldWireListeners && driver) {
    if (driver.onUiEvent) {
      driverUnsubs.push(
        driver.onUiEvent((ev) => {
          if (destroyed) return;
          options.onNodeEvent?.(toNodeId(ev.nodeId), ev.eventName, ev);
        }),
      );
    }
    if (driver.onNodeValueEvent) {
      driverUnsubs.push(
        driver.onNodeValueEvent((nodeId, eventName, rawValue) => {
          runtime.dispatchNodeValueEvent(toNodeId(nodeId), eventName, rawValue);
        }),
      );
    }
    if (driver.onAnimationEvent) {
      driverUnsubs.push(
        driver.onAnimationEvent((eventName, nodeId, rawAnimId) => {
          runtime.dispatchAnimationEvent(eventName, nodeId, rawAnimId);
        }),
      );
    }
    if (driver.onViewportChange) {
      driverUnsubs.push(
        driver.onViewportChange((width, height) => {
          if (width > 0 && height > 0) runtime.setViewport(width, height);
        }),
      );
    }
  }

  return runtime;
}
