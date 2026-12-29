import { createContext, useContext, type JSX } from 'solid-js';
import {
  computeLayout,
  flush,
  getActiveWireRegistry,
  getDefaultLayoutBackendId,
  setDefaultLayoutBackend,
  syncWireRegistry,
  type Kernel,
  type LayoutEngine,
  type NativeKernelAddon,
  type NodeId,
  type Rect,
} from '@ns-experiment/kernel';
import {
  attachActivityRootContainer,
  createKernelHostRuntime,
  logVerify,
  nowMs,
  readRegisteredBackendNames,
  verifyNativeNapiFlush,
  type AndroidGlobalBindings,
  type AnimationEventListener,
  type AnimationLifecycleEvent,
  type HostPlatform,
  type NodeValueEventListener,
  type NsLayoutBenchmarkResult,
  type PlatformHostCapabilities,
  type PlatformHostDriver,
  type PlatformHostUiEvent,
  type PlatformHostViewport,
} from '@ns-experiment/host';
import type { AndroidRuntimeBridge } from './constants.js';
import {
  createNsSolidRenderer,
  type NsSolidGestureEvent,
  type NsSolidNode,
  type NsSolidRenderer,
  type NsSolidRendererOptions,
} from './renderer.js';
import { createComponent, render, withNsSolidRenderer } from './universal.js';

export {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_ANIMATIONS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_CANVAS,
  OP_WIDGET_DYNAMIC,
  OP_WIDGET_GESTURES,
  OP_WIDGET_INPUT,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  createAndroidHostBindings,
  type AndroidRuntimeBridge,
} from './constants.js';
export {
  attachActivityRootContainer,
  type AnimationEventListener,
  type AnimationLifecycleEvent,
  type HostPlatform,
  type NodeValueEventListener,
  type NsLayoutBenchmarkResult,
  type PlatformHostCapabilities,
  type PlatformHostDriver,
  type PlatformHostUiEvent,
  type PlatformHostViewport,
};

export const VERIFY_TAG = 'NS_EXPERIMENT_SOLID_ANDROID';

export interface NsSolidHostContext {
  readonly kernel: Kernel;
  readonly renderer: NsSolidRenderer;
  readonly root: NsSolidNode;
  readonly driver: PlatformHostDriver | null;
  readonly platform: HostPlatform;
  readonly androidRuntime: AndroidRuntimeBridge | null;
  readonly nativeAddon: NativeKernelAddon | null;
  readonly isNativeNapiBackend: boolean;
  readonly viewport: { width: number; height: number };
  readonly lastFlushMs: number;
  readonly lastFlushUs: number;
  readonly lastFlushed: number;
  readonly totalFlushed: number;
  readonly flushCount: number;
  readonly nodeValueListeners: ReadonlyMap<NodeId, ReadonlySet<NodeValueEventListener>>;
  getActiveNodeCount(): number;
  mount(code: () => JSX.Element): () => void;
  unmount(): number;
  flush(forceLayout?: boolean): number;
  getRect(nodeId: NodeId): Rect;
  getNativeViewClass(nodeId: NodeId | number): string | null;
  setViewport(width: number, height: number): number;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
  dispatchNodeValueEvent(nodeId: NodeId | number, eventName: string, rawValue: string): boolean;
  dispatchGestureEvent(event: NsSolidGestureEvent): boolean;
  registerNodeValueListener(nodeId: NodeId | number, listener: NodeValueEventListener): () => void;
  setBackHandler(handler: (() => void) | null): void;
  triggerBack(): boolean;
  registerAfterFlush(hook: (drained: number) => void): () => void;
  registerViewportListener(hook: (width: number, height: number) => void): () => void;
  registerAnimationEventListener(listener: AnimationEventListener): () => void;
  getFragmentHostSupport(): boolean;
  layoutSubtreeRoot(nodeId: NodeId, widthDp: number, heightDp: number): void;
  runLayoutBenchmark(nodeCount: number): NsLayoutBenchmarkResult;
  destroy(): void;
}

export const NsSolidHostContextObj = createContext<NsSolidHostContext | null>(null);

export interface NsSolidHostProviderProps {
  readonly value: NsSolidHostContext;
  readonly children?: JSX.Element;
}

export function NsSolidHostProvider(props: NsSolidHostProviderProps): JSX.Element {
  return createComponent(NsSolidHostContextObj.Provider, {
    get value() { return props.value; },
    get children() { return props.children; },
  });
}

export function useNsSolidHost(): NsSolidHostContext | null {
  return useContext(NsSolidHostContextObj);
}

export interface CreateNsSolidHostContextOptions extends NsSolidRendererOptions {
  viewport?: { width: number; height: number } | undefined;
  /** Platform-agnostic native host driver (Android, Windows, Linux, etc.). */
  driver?: PlatformHostDriver | null | undefined;
  androidRuntime?: AndroidRuntimeBridge | null | undefined;
  nativeAddon?: NativeKernelAddon | null | undefined;
  kernel?: Kernel | undefined;
  layout?: LayoutEngine | null | undefined;
  useNativeUiBackend?: boolean | undefined;
  autoFlush?: boolean | undefined;
  onAfterFlush?: ((drained: number) => void) | undefined;
}

let lastActiveSolidHostContext: NsSolidHostContext | null = null;

export function getActiveNsSolidHostContext(): NsSolidHostContext | null {
  return lastActiveSolidHostContext;
}

export function createNsSolidHostContext(
  options: CreateNsSolidHostContextOptions = {},
): NsSolidHostContext {
  const autoFlush = options.autoFlush ?? true;
  let layoutDirty = true;
  let flushScheduled = false;
  let disposeMount: (() => void) | null = null;
  let lastFlushMs = 0;
  let lastFlushUs = 0;
  let lastFlushed = 0;
  let totalFlushed = 0;
  let flushCount = 0;

  let context!: NsSolidHostContext;
  const hostRuntime = createKernelHostRuntime({
    driver: options.driver,
    backend: options.backend,
    viewport: options.viewport,
    androidRuntime: options.androidRuntime,
    nativeAddon: options.nativeAddon,
    kernel: options.kernel,
    layout: options.layout,
    useNativeUiBackend: options.useNativeUiBackend,
    onAfterFlush: options.onAfterFlush,
    onNodeEvent: (nodeId, eventName, event) => context.dispatchNodeEvent(nodeId, eventName, event),
    onAfterNodeValueDispatch: () => { if (autoFlush) context.flush(false); },
    onViewportResize: () => { layoutDirty = true; return context.flush(true); },
    onAfterBack: () => { if (autoFlush) context.flush(false); },
  });

  const { kernel, androidRuntime } = hostRuntime;
  const scheduleAutoFlush = (): void => {
    if (!autoFlush || flushScheduled || hostRuntime.destroyed) return;
    flushScheduled = true;
    queueMicrotask(() => {
      if (!flushScheduled || hostRuntime.destroyed) return;
      flushScheduled = false;
      context.flush(false);
    });
  };

  const renderer = createNsSolidRenderer(kernel, {
    customTags: options.customTags,
    onMutate: (affectsLayout) => {
      if (affectsLayout) layoutDirty = true;
      options.onMutate?.(affectsLayout);
      scheduleAutoFlush();
    },
    onNodeClickableChange: (nodeId, clickable) => {
      hostRuntime.setNodeClickable(nodeId, clickable);
      options.onNodeClickableChange?.(nodeId, clickable);
    },
  });

  const root = renderer.createElement('view');
  hostRuntime.attachRoot(root.id);

  context = {
    kernel,
    renderer,
    root,
    driver: hostRuntime.driver,
    platform: hostRuntime.platform,
    androidRuntime,
    nativeAddon: hostRuntime.nativeAddon,
    isNativeNapiBackend: hostRuntime.isNativeNapiBackend,
    viewport: hostRuntime.viewport,
    nodeValueListeners: hostRuntime.nodeValueListeners,
    get lastFlushMs() { return lastFlushMs; },
    get lastFlushUs() { return lastFlushUs; },
    get lastFlushed() { return lastFlushed; },
    get totalFlushed() { return totalFlushed; },
    get flushCount() { return flushCount; },
    getActiveNodeCount: () => renderer.getActiveNodeCount(),

    mount(code: () => JSX.Element): () => void {
      if (hostRuntime.destroyed) return () => {};
      if (disposeMount) {
        disposeMount();
        disposeMount = null;
      }
      const disposer = render(
        () => createComponent(NsSolidHostContextObj.Provider, { value: context, get children() { return code(); } }),
        root,
      );
      disposeMount = () => {
        disposer();
        disposeMount = null;
      };
      layoutDirty = true;
      context.flush(true);
      return disposeMount;
    },

    unmount(): number {
      if (disposeMount) {
        disposeMount();
        disposeMount = null;
      }
      layoutDirty = true;
      return context.flush(false);
    },

    flush(forceLayout = false): number {
      if (hostRuntime.destroyed) return 0;
      flushScheduled = false;
      if (forceLayout || layoutDirty) {
        computeLayout(kernel, root.id, hostRuntime.viewport.width, hostRuntime.viewport.height);
        layoutDirty = false;
      }
      const t0 = nowMs();
      const drained = renderer.flush();
      const elapsedMs = Math.max(0, nowMs() - t0);
      lastFlushMs = elapsedMs;
      lastFlushUs = Math.round(elapsedMs * 1000);
      lastFlushed = drained;
      totalFlushed += drained;
      flushCount += 1;
      hostRuntime.notifyAfterFlush(drained);
      return drained;
    },

    getRect: (nodeId) => hostRuntime.getRect(nodeId),
    getNativeViewClass: (nodeId) => hostRuntime.getNativeViewClass(nodeId),
    setViewport: (w, h) => withNsSolidRenderer(renderer, () => hostRuntime.setViewport(w, h)),

    dispatchNodeEvent(nodeId, eventName, event = { nodeId, eventName }): boolean {
      if (hostRuntime.destroyed) return false;
      const handled = withNsSolidRenderer(renderer, () => renderer.dispatchNodeEvent(nodeId, eventName, event));
      if (handled && autoFlush) context.flush(false);
      return handled;
    },

    dispatchNodeValueEvent: (nodeId, eventName, rawValue) =>
      withNsSolidRenderer(renderer, () => hostRuntime.dispatchNodeValueEvent(nodeId, eventName, rawValue)),

    dispatchGestureEvent(event): boolean {
      if (hostRuntime.destroyed) return false;
      const handled = withNsSolidRenderer(renderer, () => renderer.dispatchGestureEvent(event));
      if (handled && autoFlush) context.flush(false);
      return handled;
    },

    registerNodeValueListener: (nodeId, listener) => hostRuntime.registerNodeValueListener(nodeId, listener),
    setBackHandler: (handler) => hostRuntime.setBackHandler(handler ? () => withNsSolidRenderer(renderer, handler) : null),
    triggerBack: () => hostRuntime.triggerBack(),
    registerAfterFlush: (hook) => hostRuntime.registerAfterFlush(hook),
    registerViewportListener: (hook) => hostRuntime.registerViewportListener((w, h) => withNsSolidRenderer(renderer, () => hook(w, h))),
    registerAnimationEventListener: (listener) => hostRuntime.registerAnimationEventListener(listener),
    getFragmentHostSupport: () => hostRuntime.getFragmentHostSupport(),
    layoutSubtreeRoot: (nodeId, widthDp, heightDp) => hostRuntime.layoutSubtreeRoot(nodeId, widthDp, heightDp),
    runLayoutBenchmark: (nodeCount) => hostRuntime.runLayoutBenchmark(nodeCount),

    destroy(): void {
      if (hostRuntime.destroyed) return;
      flushScheduled = false;
      if (disposeMount) {
        disposeMount();
        disposeMount = null;
      }
      renderer.destroySubtree(root);
      flush(kernel);
      hostRuntime.destroy();
      if (lastActiveSolidHostContext === context) lastActiveSolidHostContext = null;
    },
  };

  lastActiveSolidHostContext = context;
  return context;
}

export interface RunNativeScriptSolidAppOptions extends CreateNsSolidHostContextOptions {
  hostContext?: NsSolidHostContext | undefined;
  activity?: unknown;
  headless?: boolean | undefined;
}

export function runNativeScriptSolidApp(
  RootComponent: () => JSX.Element,
  options: RunNativeScriptSolidAppOptions = {},
): NsSolidHostContext | null {
  const explicitDriver = options.hostContext?.driver ?? options.driver ?? null;

  if (explicitDriver) {
    if (!options.hostContext && getActiveWireRegistry() === null) {
      explicitDriver.syncWireRegistry?.();
    }
    const ownsHostContext = !options.hostContext;
    const hostContext =
      options.hostContext ?? createNsSolidHostContext({ ...options, driver: explicitDriver });
    try {
      hostContext.mount(() => createComponent(RootComponent, {}));
      return hostContext;
    } catch (err) {
      if (ownsHostContext) hostContext.destroy();
      throw err;
    }
  }

  const g = globalThis as unknown as AndroidGlobalBindings;
  let androidRuntime: AndroidRuntimeBridge | null =
    options.hostContext?.androidRuntime ?? options.androidRuntime ?? null;
  if (!androidRuntime) {
    const runtimeFactory = g.org?.nativescript?.experiment?.NsAndroidRuntime;
    const act = options.activity as { getApplicationContext?: () => unknown } | undefined;
    const ctx =
      act && typeof act.getApplicationContext === 'function'
        ? act.getApplicationContext()
        : (options.activity ?? g.com?.tns?.NativeScriptApplication?.getInstance());
    if (ctx && runtimeFactory) androidRuntime = runtimeFactory.getInstance(ctx);
  }

  if (!androidRuntime && !options.headless && !options.hostContext) return null;
  if (options.backend !== undefined) setDefaultLayoutBackend(options.backend, androidRuntime);

  const registeredBackends = readRegisteredBackendNames(androidRuntime);
  if (androidRuntime && !options.hostContext) {
    if (options.activity) attachActivityRootContainer(androidRuntime, options.activity);
    const napiOk = androidRuntime.installNapiBindings();
    if (getActiveWireRegistry() === null) syncWireRegistry();
    const defaultBackendId = androidRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    logVerify(VERIFY_TAG, `BOOT napi_installed=${napiOk} backends=[${registeredBackends.join(',')}] defaultBackend=${defaultBackendId}`);
  }

  const ownsHostContext = !options.hostContext;
  const hostContext =
    options.hostContext ?? createNsSolidHostContext({ ...options, backend: undefined, androidRuntime });

  try {
    hostContext.mount(() => createComponent(RootComponent, {}));
    if (androidRuntime) {
      const rootRect = hostContext.getRect(hostContext.root.id);
      const nodeCount = hostContext.getActiveNodeCount();
      const mountOk = rootRect.width > 0 && rootRect.height > 0 && nodeCount > 1 && androidRuntime.verifyRenderedTree();
      const backendLabel = hostContext.isNativeNapiBackend
        ? registeredBackends.length > 0 ? `napi-${registeredBackends.join('+')}` : 'napi-native'
        : 'js-fallback';
      logVerify(VERIFY_TAG, `${mountOk ? 'PASS' : 'FAIL'} solid_mount backend=${backendLabel} root=${Math.round(rootRect.width)}x${Math.round(rootRect.height)} nodes=${nodeCount} drained=${hostContext.totalFlushed} flushUs=${hostContext.lastFlushUs}`, !mountOk);

      const beforeCount = hostContext.flushCount;
      hostContext.flush(false);
      const flushOk = hostContext.flushCount > beforeCount && hostContext.totalFlushed > 0;
      logVerify(VERIFY_TAG, `${flushOk ? 'PASS' : 'FAIL'} solid_reactive_flush flushCount=${hostContext.flushCount} totalDrained=${hostContext.totalFlushed} flushUs=${hostContext.lastFlushUs}`, !flushOk);

      const napiFlushOk = verifyNativeNapiFlush(hostContext.nativeAddon);
      const nativeTreeOk = androidRuntime.verifyRenderedTree() && napiFlushOk;
      androidRuntime.emitVerificationLog(VERIFY_TAG);
      logVerify(VERIFY_TAG, `${nativeTreeOk ? 'PASS' : 'FAIL'} native_render_tree nodes=${nodeCount} backends=[${registeredBackends.join(',')}] napi=${hostContext.nativeAddon !== null} napi_ui=${hostContext.isNativeNapiBackend} napi_flush=${napiFlushOk}`, !nativeTreeOk);
      logVerify(VERIFY_TAG, `${mountOk && flushOk && nativeTreeOk ? 'PASS' : 'FAIL'} ALL_CHECKS_COMPLETE`, !(mountOk && flushOk && nativeTreeOk));
    }
    return hostContext;
  } catch (err) {
    if (ownsHostContext) hostContext.destroy();
    logVerify(VERIFY_TAG, `FAIL bootstrap_error ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`, true);
    throw err;
  }
}
