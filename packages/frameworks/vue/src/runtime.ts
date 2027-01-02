import { inject, type App, type Component, type InjectionKey } from '@vue/runtime-core';
import {
  computeLayout, flush, toNodeId,
  type Kernel, type LayoutEngine, type NativeKernelAddon, type NodeId, type Rect,
} from '@ns-experiment/kernel';
import {
  createKernelHostRuntime,
  type AndroidRuntimeBridge,
  type HostPlatform,
  type NsLayoutBenchmarkResult,
  type PlatformHostCapabilities,
  type PlatformHostDriver,
  type PlatformHostUiEvent,
  type PlatformHostViewport,
} from '@ns-experiment/host';
import {
  createNsVueApp, createNsVueRendererOptions,
  type NsVueApp, type NsVueElement, type NsVueRendererConfig, type NsVueRendererOptions,
} from './renderer.js';

export * from './constants.js';
export {
  VERIFY_TAG, getActiveNsVueHostContext, runNativeScriptVueApp, type RunNativeScriptVueAppOptions,
} from './bootstrap.js';
export type {
  HostPlatform,
  NsLayoutBenchmarkResult,
  PlatformHostCapabilities,
  PlatformHostDriver,
  PlatformHostUiEvent,
  PlatformHostViewport,
};

/** Injectable Vue 3 host runtime context hiding kernel, MasonKit, and Android runtime plumbing. */
export interface NsVueHostContext {
  readonly kernel: Kernel;
  readonly ops: NsVueRendererOptions;
  readonly root: NsVueElement;
  readonly vueApp: NsVueApp | null;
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
  getActiveNodeCount(): number;
  mount(
    rootComponent: Component,
    props?: Record<string, unknown>,
    configureApp?: (app: App<NsVueElement>, host: NsVueHostContext) => void,
  ): NsVueApp;
  flush(): number;
  getRect(nodeId: NodeId): Rect;
  getNativeViewClass(nodeId: NodeId | number): string | null;
  setViewport(width: number, height: number): number;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
  registerNodeValueListener(nodeId: NodeId | number, listener: (eventName: string, rawValue: string) => void): () => void;
  registerAnimationEventListener(listener: (animId: number, event: 'start' | 'finish' | 'cancel', nodeId: number) => void): () => void;
  getFragmentHostSupport(): boolean;
  layoutSubtreeRoot(nodeId: NodeId, widthDp: number, heightDp: number): void;
  setBackHandler(handler: (() => void) | null): void;
  triggerBack(): boolean;
  registerAfterFlush(hook: (drained: number) => void): () => void;
  registerViewportListener(hook: (width: number, height: number) => void): () => void;
  runLayoutBenchmark(nodeCount: number): NsLayoutBenchmarkResult;
  destroy(): void;
}

export const NS_VUE_HOST_KEY: InjectionKey<NsVueHostContext> = Symbol('NS_VUE_HOST_CONTEXT');

export function useNsVueHost(): NsVueHostContext | null {
  return inject(NS_VUE_HOST_KEY, null);
}

export interface CreateNsVueHostContextOptions extends NsVueRendererConfig {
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

function extractRawNodeValue(event: unknown): string {
  if (event === null || event === undefined) return '';
  if (typeof event === 'string' || typeof event === 'number' || typeof event === 'boolean') return String(event);
  if (typeof event === 'object') {
    const e = event as { text?: unknown; value?: unknown; checked?: unknown; target?: { value?: unknown; checked?: unknown } | null };
    const raw = e.text ?? e.value ?? e.checked ?? e.target?.checked ?? e.target?.value;
    return raw === null || raw === undefined ? '' : String(raw);
  }
  return '';
}

/** Creates a self-contained `@ns-experiment/kernel` + MasonKit + Vue 3 host context. */
export function createNsVueHostContext(options: CreateNsVueHostContextOptions = {}): NsVueHostContext {
  let ops!: NsVueRendererOptions;
  let mountedApp: NsVueApp | null = null;
  let context!: NsVueHostContext;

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
    onNodeEvent: (nodeId, eventName, event) => ops.dispatchNodeEvent(nodeId, eventName, event),
    onViewportResize: () => context.flush(),
  });

  ops = createNsVueRendererOptions(hostRuntime.kernel, {
    customTags: options.customTags,
    onMutate: options.onMutate,
    onNodeClickableChange: (nodeId, clickable) => {
      hostRuntime.setNodeClickable(nodeId, clickable);
      options.onNodeClickableChange?.(nodeId, clickable);
    },
  });

  const root = ops.createElement('view');
  hostRuntime.attachRoot(root.id);

  context = {
    kernel: hostRuntime.kernel,
    ops,
    root,
    get vueApp() { return mountedApp; },
    driver: hostRuntime.driver,
    platform: hostRuntime.platform,
    androidRuntime: hostRuntime.androidRuntime,
    nativeAddon: hostRuntime.nativeAddon,
    isNativeNapiBackend: hostRuntime.isNativeNapiBackend,
    viewport: hostRuntime.viewport,
    get lastFlushMs() { return mountedApp?.lastFlushMs ?? 0; },
    get lastFlushUs() { return mountedApp?.lastFlushUs ?? 0; },
    get lastFlushed() { return mountedApp?.lastFlushed ?? 0; },
    get totalFlushed() { return mountedApp?.totalFlushed ?? 0; },
    get flushCount() { return mountedApp?.flushCount ?? 0; },
    getActiveNodeCount: () => ops.getActiveNodeCount(),
    mount(rootComponent, props, configureApp) {
      if (mountedApp) { mountedApp.unmount(); mountedApp = null; }
      const { width, height } = hostRuntime.viewport;
      const vueApp = createNsVueApp(rootComponent, hostRuntime.kernel, {
        ops,
        rootElement: root,
        viewport: { width, height },
        props,
        autoFlush: options.autoFlush ?? true,
        onAfterFlush: (drained) => hostRuntime.notifyAfterFlush(drained),
        configureApp: (app) => {
          app.provide(NS_VUE_HOST_KEY, context);
          configureApp?.(app, context);
        },
      });
      mountedApp = vueApp;
      vueApp.mount({ width, height });
      return vueApp;
    },
    flush() {
      if (hostRuntime.destroyed) return 0;
      const { width, height } = hostRuntime.viewport;
      if (mountedApp) return mountedApp.flush({ width, height });
      computeLayout(hostRuntime.kernel, root.id, width, height);
      const drained = flush(hostRuntime.kernel);
      ops.flushClickableChanges();
      hostRuntime.notifyAfterFlush(drained);
      return drained;
    },
    getRect: (nodeId) => hostRuntime.getRect(nodeId),
    getNativeViewClass: (nodeId) => hostRuntime.getNativeViewClass(nodeId),
    setViewport: (w, h) => hostRuntime.setViewport(w, h),
    dispatchNodeEvent(nodeId, eventName, event = { nodeId, eventName }) {
      if (hostRuntime.destroyed) return false;
      if (eventName === 'anim:start' || eventName === 'anim:finish' || eventName === 'anim:cancel') {
        return hostRuntime.dispatchAnimationEvent(eventName, nodeId, event);
      }
      const listeners = hostRuntime.nodeValueListeners.get(toNodeId(Number(nodeId)));
      if (listeners && listeners.size > 0) {
        return hostRuntime.dispatchNodeValueEvent(nodeId, eventName, extractRawNodeValue(event));
      }
      return ops.dispatchNodeEvent(nodeId, eventName, event);
    },
    registerNodeValueListener: (id, fn) => hostRuntime.registerNodeValueListener(id, fn),
    registerAnimationEventListener: (fn) => hostRuntime.registerAnimationEventListener(fn),
    getFragmentHostSupport: () => hostRuntime.getFragmentHostSupport(),
    layoutSubtreeRoot: (nodeId, widthDp, heightDp) =>
      hostRuntime.layoutSubtreeRoot(nodeId, widthDp, heightDp),
    setBackHandler: (handler) => hostRuntime.setBackHandler(handler),
    triggerBack: () => hostRuntime.triggerBack(),
    registerAfterFlush: (hook) => hostRuntime.registerAfterFlush(hook),
    registerViewportListener: (hook) => hostRuntime.registerViewportListener(hook),
    runLayoutBenchmark: (n) => hostRuntime.runLayoutBenchmark(n),
    destroy() {
      if (hostRuntime.destroyed) return;
      if (mountedApp) { mountedApp.unmount(); mountedApp = null; }
      ops.remove(root);
      flush(hostRuntime.kernel);
      ops.dispose();
      hostRuntime.destroy();
    },
  };

  return context;
}
