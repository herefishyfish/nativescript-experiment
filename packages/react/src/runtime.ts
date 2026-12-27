import {
  createContext,
  createElement,
  useContext,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  attachActivityRootContainer,
  createAndroidHostBindings,
  createIosHostBindings,
  createKernelHostRuntime,
  logVerify as hostLogVerify,
  readRegisteredBackendNames,
  resolveIosRuntime,
  syncIosWireManifest,
  verifyNativeNapiFlush,
  type AndroidGlobalBindings,
  type AndroidRuntimeBridge,
  type AnimationEventListener,
  type IosGlobalBindings,
  type IosRuntimeBridge,
  type NodeValueEventListener,
  type NsLayoutBenchmarkResult,
} from '@ns-experiment/host';
import {
  flush,
  getActiveWireRegistry,
  getDefaultLayoutBackendId,
  setDefaultLayoutBackend,
  syncWireRegistry,
  type Kernel,
  type LayoutBackendSpec,
  type LayoutEngine,
  type NativeKernelAddon,
  type NodeId,
  type Rect,
} from '@ns-experiment/kernel';
import {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_ANIMATIONS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_CANVAS,
  OP_WIDGET_DYNAMIC,
  OP_WIDGET_GESTURES,
  OP_WIDGET_INPUT,
  OP_WIDGET_LIST,
  OP_WIDGET_NAVIGATION,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
} from './constants.js';
import {
  createNsReactRoot,
  type NsReactHostConfig,
  type NsReactHostConfigOptions,
  type NsReactInstance,
  type NsReactRoot,
} from './reconciler.js';

export {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_ANIMATIONS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_CANVAS,
  OP_WIDGET_DYNAMIC,
  OP_WIDGET_GESTURES,
  OP_WIDGET_INPUT,
  OP_WIDGET_LIST,
  OP_WIDGET_NAVIGATION,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  attachActivityRootContainer,
  createAndroidHostBindings,
  createIosHostBindings,
  type AndroidRuntimeBridge,
  type IosRuntimeBridge,
  type NsLayoutBenchmarkResult,
};

export const VERIFY_TAG = 'NS_EXPERIMENT_REACT_ANDROID';
export const VERIFY_TAG_IOS = 'NS_EXPERIMENT_REACT_IOS';

function logVerify(message: string, isError = false, tag = VERIFY_TAG): void {
  hostLogVerify(tag, message, isError);
}

/**
 * React-context-backed host runtime hiding `@ns-experiment/kernel`, MasonKit, and
 * `NsAndroidRuntime` behind `@ns-experiment/react` while exposing live layout rects,
 * SAB counters, N-API timing, hardware Back handling, and layout benchmarks.
 */
export interface NsReactHostContext {
  readonly kernel: Kernel;
  readonly reactRoot: NsReactRoot;
  readonly hostConfig: NsReactHostConfig;
  readonly root: NsReactInstance;
  readonly androidRuntime: AndroidRuntimeBridge | null;
  readonly iosRuntime: IosRuntimeBridge | null;
  readonly nativeAddon: NativeKernelAddon | null;
  /** True when UI frames flush in ONE single C11 N-API `ns_kernel_flush()` call. */
  readonly isNativeNapiBackend: boolean;
  readonly viewport: { width: number; height: number };
  readonly lastFlushMs: number;
  readonly lastFlushUs: number;
  readonly lastFlushed: number;
  readonly totalFlushed: number;
  readonly activeNodeCount: number;
  render(element: ReactNode): void;
  flush(): number;
  flushSync<R>(fn: () => R): R;
  getRect(nodeId: NodeId): Rect;
  setViewport(width: number, height: number): number;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
  dispatchNodeValueEvent(nodeId: NodeId | number, eventName: string, rawValue: string): boolean;
  setBackHandler(handler: (() => void) | null): void;
  triggerBack(): boolean;
  /** Returns true when running on Android with native `"ns/FragmentHost"` support. */
  getFragmentHostSupport(): boolean;
  /** Computes and applies layout for a Fragment-hosted page subtree root at `(widthDp, heightDp)`. */
  layoutSubtreeRoot(nodeId: NodeId | number, widthDp: number, heightDp: number): void;
  registerAfterFlush(hook: (drained: number) => void): () => void;
  registerViewportListener(hook: (width: number, height: number) => void): () => void;
  /**
   * Registers a direct listener for native `NsUiEventListener.onNodeValueEvent` callbacks
   * targeting a dynamic widget `nodeId` (e.g. `ns/CollectionView` `itemTap` / `itemAction` / `loadMoreItems`).
   */
  registerNodeValueListener(
    nodeId: NodeId | number,
    listener: NodeValueEventListener,
  ): () => void;
  /**
   * Registers a listener for native UI-thread animation lifecycle callbacks
   * (`anim:start`, `anim:finish`, `anim:cancel`) emitted by `NsAnimationEngine`.
   */
  registerAnimationEventListener(listener: AnimationEventListener): () => void;
  runLayoutBenchmark(nodeCount: number): NsLayoutBenchmarkResult;
  destroy(): void;
}

const NsReactHostReactContext = createContext<NsReactHostContext | null>(null);

export interface NsReactHostProviderProps {
  readonly value: NsReactHostContext;
  readonly children?: ReactNode | undefined;
}

export function NsReactHostProvider({ value, children }: NsReactHostProviderProps) {
  return createElement(NsReactHostReactContext.Provider, { value }, children);
}

export function useNsReactHost(): NsReactHostContext | null {
  return useContext(NsReactHostReactContext);
}

export interface CreateNsReactHostContextOptions extends NsReactHostConfigOptions {
  viewport?: { width: number; height: number } | undefined;
  androidRuntime?: AndroidRuntimeBridge | null | undefined;
  iosRuntime?: IosRuntimeBridge | null | undefined;
  nativeAddon?: NativeKernelAddon | null | undefined;
  kernel?: Kernel | undefined;
  /** Optional custom headless JS layout engine (DIP override; defaults to kernel headless layout). */
  layout?: LayoutEngine | null | undefined;
  /** Explicitly opt into or out of the single-call native C11 N-API UI backend. */
  useNativeUiBackend?: boolean | undefined;
  concurrent?: boolean | undefined;
}

let lastActiveReactHostContext: NsReactHostContext | null = null;

/** Returns the most recently created `NsReactHostContext` (useful in tests & diagnostics). */
export function getActiveNsReactHostContext(): NsReactHostContext | null {
  return lastActiveReactHostContext;
}

/**
 * Creates a self-contained `@ns-experiment/kernel` + MasonKit + `NsReactRoot` host context.
 */
export function createNsReactHostContext(
  options: CreateNsReactHostContextOptions = {},
): NsReactHostContext {
  let context!: NsReactHostContext;
  let reactRoot!: NsReactRoot;

  const hostRuntime = createKernelHostRuntime({
    backend: options.backend,
    viewport: options.viewport,
    androidRuntime: options.androidRuntime,
    iosRuntime: options.iosRuntime,
    nativeAddon: options.nativeAddon,
    kernel: options.kernel,
    layout: options.layout,
    useNativeUiBackend: options.useNativeUiBackend,
    onAfterFlush: options.onAfterFlush,
    onNodeEvent: (nodeId, eventName, event) => context.dispatchNodeEvent(nodeId, eventName, event),
    onAfterNodeValueDispatch: () => {
      reactRoot.flush();
    },
    onAfterBack: () => {
      reactRoot.flush();
    },
    onViewportResize: () => {
      reactRoot.container.viewport = hostRuntime.viewport;
      return reactRoot.flush();
    },
  });

  const { kernel, androidRuntime, iosRuntime, nativeAddon, isNativeNapiBackend, viewport } =
    hostRuntime;

  reactRoot = createNsReactRoot(kernel, {
    viewport,
    concurrent: options.concurrent,
    customTags: options.customTags,
    onNodeClickableChange: (nodeId, clickable) => {
      androidRuntime?.setNodeClickable?.(nodeId, clickable);
      iosRuntime?.setNodeClickable?.(nodeId, clickable);
      options.onNodeClickableChange?.(nodeId, clickable);
    },
    onAfterFlush: (drained) => {
      hostRuntime.notifyAfterFlush(drained);
    },
  });

  const { hostConfig } = reactRoot;
  const root = reactRoot.container.root;
  hostRuntime.attachRoot(root.id);

  let destroyed = false;

  context = {
    kernel,
    reactRoot,
    hostConfig,
    root,
    androidRuntime,
    iosRuntime,
    nativeAddon,
    isNativeNapiBackend,
    viewport,

    get lastFlushMs(): number {
      return hostConfig.lastFlushMs;
    },
    get lastFlushUs(): number {
      return hostConfig.lastFlushUs;
    },
    get lastFlushed(): number {
      return hostConfig.lastFlushed;
    },
    get totalFlushed(): number {
      return hostConfig.totalFlushed;
    },
    get activeNodeCount(): number {
      return hostConfig.activeNodeCount;
    },

    render(element: ReactNode): void {
      if (destroyed) return;
      reactRoot.render(createElement(NsReactHostProvider, { value: context }, element));
      reactRoot.flush();
    },

    flush(): number {
      if (destroyed) return 0;
      return reactRoot.flush();
    },

    flushSync<R>(fn: () => R): R {
      return reactRoot.flushSync(fn);
    },

    getRect(nodeId: NodeId): Rect {
      return hostRuntime.getRect(nodeId);
    },

    setViewport(width: number, height: number): number {
      return hostRuntime.setViewport(width, height);
    },

    dispatchNodeEvent(
      nodeId: NodeId,
      eventName: string,
      event: unknown = { nodeId, eventName },
    ): boolean {
      if (destroyed) return false;
      const handled = reactRoot.flushSync(() =>
        hostConfig.dispatchNodeEvent(nodeId, eventName, event),
      );
      if (handled) reactRoot.flush();
      return handled;
    },

    dispatchNodeValueEvent(
      nodeId: NodeId | number,
      eventName: string,
      rawValue: string,
    ): boolean {
      if (destroyed) return false;
      return hostRuntime.dispatchNodeValueEvent(nodeId, eventName, rawValue);
    },

    setBackHandler(handler: (() => void) | null): void {
      hostRuntime.setBackHandler(
        handler
          ? () => {
              reactRoot.flushSync(() => {
                handler();
              });
            }
          : null,
      );
    },

    triggerBack(): boolean {
      return hostRuntime.triggerBack();
    },

    getFragmentHostSupport(): boolean {
      return hostRuntime.getFragmentHostSupport();
    },

    layoutSubtreeRoot(nodeId: NodeId | number, widthDp: number, heightDp: number): void {
      hostRuntime.layoutSubtreeRoot(nodeId, widthDp, heightDp);
    },

    registerAfterFlush(hook: (drained: number) => void): () => void {
      return hostRuntime.registerAfterFlush(hook);
    },

    registerViewportListener(hook: (width: number, height: number) => void): () => void {
      return hostRuntime.registerViewportListener((w, h) => {
        reactRoot.flushSync(() => {
          hook(w, h);
        });
      });
    },

    registerNodeValueListener(
      nodeId: NodeId | number,
      listener: NodeValueEventListener,
    ): () => void {
      return hostRuntime.registerNodeValueListener(nodeId, (eventName, rawValue) => {
        reactRoot.flushSync(() => {
          listener(eventName, rawValue);
        });
      });
    },

    registerAnimationEventListener(listener: AnimationEventListener): () => void {
      return hostRuntime.registerAnimationEventListener(listener);
    },

    runLayoutBenchmark(nodeCount: number): NsLayoutBenchmarkResult {
      return hostRuntime.runLayoutBenchmark(nodeCount);
    },

    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      reactRoot.unmount();
      hostConfig.detachDeletedInstance(root);
      flush(kernel);
      const ctxInternal = NsReactHostReactContext as unknown as {
        _currentRenderer?: unknown;
        _currentRenderer2?: unknown;
      };
      ctxInternal._currentRenderer = null;
      ctxInternal._currentRenderer2 = null;
      hostRuntime.destroy();
    },
  };

  lastActiveReactHostContext = context;
  return context;
}

export interface RunNativeScriptReactAppOptions {
  /** Optional default layout backend (`'standard'`, `'mason'`, `'yoga'`, or numeric ID). */
  backend?: LayoutBackendSpec | undefined;
  /** Optional stock Android Activity (e.g. `com.tns.NativeScriptActivity`) to attach the root container onto. */
  activity?: unknown;
  /** Optional iOS `UIViewController` to attach the root container onto. */
  viewController?: unknown;
  /** Optional explicit Android runtime override (primarily for tests). */
  androidRuntime?: AndroidRuntimeBridge | null | undefined;
  /** Optional explicit iOS runtime override (primarily for tests). */
  iosRuntime?: IosRuntimeBridge | null | undefined;
  /** Optional explicit N-API addon override (primarily for tests). */
  nativeAddon?: NativeKernelAddon | null | undefined;
  /** Optional explicit viewport override. */
  viewport?: { width: number; height: number } | undefined;
  /** Set true to run in headless Node/Vitest without an Android Activity. */
  headless?: boolean | undefined;
  /** Explicitly opt into or out of the single-call native C11 N-API UI backend. */
  useNativeUiBackend?: boolean | undefined;
}

/**
 * Idiomatic NativeScript React 19 entry point hiding all `@ns-experiment/kernel`,
 * MasonKit, N-API, and `NsAndroidRuntime` plumbing behind `@ns-experiment/react`.
 */
export function runNativeScriptReactApp(
  RootComponent: ComponentType,
  options: RunNativeScriptReactAppOptions = {},
): NsReactHostContext | null {
  const g = globalThis as unknown as AndroidGlobalBindings & IosGlobalBindings;

  let androidRuntime: AndroidRuntimeBridge | null = options.androidRuntime ?? null;
  if (!androidRuntime && !options.iosRuntime) {
    const runtimeFactory = g.org?.nativescript?.experiment?.NsAndroidRuntime;
    const act = options.activity as { getApplicationContext?: () => unknown } | undefined;
    const ctx =
      act && typeof act.getApplicationContext === 'function'
        ? act.getApplicationContext()
        : (options.activity ?? g.com?.tns?.NativeScriptApplication?.getInstance());
    if (ctx && runtimeFactory) {
      androidRuntime = runtimeFactory.getInstance(ctx);
    }
  }

  let iosRuntime: IosRuntimeBridge | null = null;
  if (!androidRuntime) {
    iosRuntime = options.iosRuntime ?? resolveIosRuntime();
  }

  if (!androidRuntime && !iosRuntime && !options.headless) {
    // Non-native module import (e.g. Vitest or build-time inspection): do not auto-boot.
    return null;
  }

  const verifyTag = iosRuntime ? VERIFY_TAG_IOS : VERIFY_TAG;
  if (options.backend !== undefined) {
    const resolvedBackendId = setDefaultLayoutBackend(options.backend, androidRuntime);
    if (iosRuntime && typeof iosRuntime.setDefaultBackend === 'function') {
      iosRuntime.setDefaultBackend(resolvedBackendId);
    }
  }

  const registeredBackends = readRegisteredBackendNames(androidRuntime ?? iosRuntime);
  if (androidRuntime) {
    if (options.activity) {
      attachActivityRootContainer(androidRuntime, options.activity);
    }
    const napiOk = androidRuntime.installNapiBindings();
    if (getActiveWireRegistry() === null) {
      syncWireRegistry();
    }
    const defaultBackendId = androidRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    logVerify(
      `BOOT napi_installed=${napiOk} backends=[${registeredBackends.join(',')}] defaultBackend=${defaultBackendId}`,
      false,
      verifyTag,
    );
  } else if (iosRuntime) {
    if (options.viewController !== undefined) {
      iosRuntime.attachRootContainer(options.viewController);
    }
    const napiOk = iosRuntime.installNapiBindings();
    syncIosWireManifest(iosRuntime);
    const defaultBackendId = iosRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    logVerify(
      `BOOT napi_installed=${napiOk} backends=[${registeredBackends.join(',')}] defaultBackend=${defaultBackendId}`,
      false,
      verifyTag,
    );
  }

  const hostContext = createNsReactHostContext({
    androidRuntime,
    iosRuntime,
    nativeAddon: options.nativeAddon,
    viewport: options.viewport,
    useNativeUiBackend: options.useNativeUiBackend,
  });

  try {
    hostContext.render(createElement(RootComponent));

    const activeRuntime = androidRuntime ?? iosRuntime;
    if (activeRuntime) {
      const rootRect = hostContext.getRect(hostContext.root.id);
      const nodeCount = hostContext.activeNodeCount;
      const mountRenderOk = activeRuntime.verifyRenderedTree();
      const mountOk = rootRect.width > 0 && rootRect.height > 0 && nodeCount > 1 && mountRenderOk;

      const backendLabel = hostContext.isNativeNapiBackend
        ? registeredBackends.length > 0
          ? `napi-${registeredBackends.join('+')}`
          : 'napi-native'
        : 'js-fallback';
      logVerify(
        `${mountOk ? 'PASS' : 'FAIL'} react_mount ` +
          `backend=${backendLabel} ` +
          `root=${Math.round(rootRect.width)}x${Math.round(rootRect.height)} ` +
          `nodes=${nodeCount} drained=${hostContext.totalFlushed} ` +
          `flushUs=${hostContext.lastFlushUs}`,
        !mountOk,
        verifyTag,
      );

      hostContext.flush();
      const flushOk = hostContext.hostConfig.flushCount > 0 && hostContext.totalFlushed > 0;
      logVerify(
        `${flushOk ? 'PASS' : 'FAIL'} react_state_update ` +
          `flushCount=${hostContext.hostConfig.flushCount} totalDrained=${hostContext.totalFlushed} ` +
          `flushUs=${hostContext.lastFlushUs}`,
        !flushOk,
        verifyTag,
      );

      const napiAvailable = hostContext.nativeAddon !== null;
      const napiFlushOk = verifyNativeNapiFlush(hostContext.nativeAddon);
      const nativeRenderVerified = activeRuntime.verifyRenderedTree();
      activeRuntime.emitVerificationLog(verifyTag);
      const nativeTreeOk = nativeRenderVerified && napiFlushOk;

      logVerify(
        `${nativeTreeOk ? 'PASS' : 'FAIL'} native_render_tree ` +
          `nodes=${nodeCount} backends=[${registeredBackends.join(',')}] ` +
          `napi=${napiAvailable} napi_ui=${hostContext.isNativeNapiBackend} napi_flush=${napiFlushOk}`,
        !nativeTreeOk,
        verifyTag,
      );

      const passed = mountOk && flushOk && nativeTreeOk;
      logVerify(`${passed ? 'PASS' : 'FAIL'} ALL_CHECKS_COMPLETE`, !passed, verifyTag);
    }

    return hostContext;
  } catch (err) {
    logVerify(
      `FAIL bootstrap_error ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
      true,
      verifyTag,
    );
    throw err;
  }
}
