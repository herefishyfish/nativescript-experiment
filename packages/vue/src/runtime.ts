import { inject, type Component, type InjectionKey } from '@vue/runtime-core';
import {
  DisplayMode,
  FlexDirection,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  computeLayout,
  createDefaultLayoutEngine,
  createKernel,
  flush,
  getDefaultLayoutBackendId,
  setDefaultLayoutBackend,
  setRoot,
  setStyleF32,
  setStyleI32,
  setWidgetStringProp,
  toNodeId,
  type Kernel,
  type LayoutEngine,
  type NativeKernelAddon,
  type NodeId,
  type Rect,
} from '@ns-experiment/kernel';
import {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_INPUT,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  createAndroidHostBindings,
  type AndroidRuntimeBridge,
} from './constants.js';
import {
  createNsVueApp,
  createNsVueRendererOptions,
  type NsVueApp,
  type NsVueElement,
  type NsVueRendererConfig,
  type NsVueRendererOptions,
} from './renderer.js';

export {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_INPUT,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  createAndroidHostBindings,
  type AndroidRuntimeBridge,
};

export const VERIFY_TAG = 'NS_EXPERIMENT_VUE_ANDROID';

interface AndroidGlobalBindings {
  __nsExperimentNativeKernel?: NativeKernelAddon & { ns_kernel_abi_version?: () => number };
  android?: {
    util?: { Log?: { i(tag: string, msg: string): number; e(tag: string, msg: string): number } };
  };
  com?: {
    tns?: {
      NativeScriptApplication?: { getInstance(): unknown };
    };
  };
  java?: {
    lang?: {
      Runnable?: new (impl: { run(): void }) => unknown;
    };
  };
  org?: {
    nativescript?: {
      experiment?: {
        NsAndroidRuntime?: { getInstance(context: unknown): AndroidRuntimeBridge };
        NsUiEventListener?: new (impl: {
          onNodeEvent(nodeId: number, eventName: string): void;
          onNodeValueEvent(nodeId: number, eventName: string, value: string): void;
        }) => unknown;
        NsViewportListener?: new (impl: {
          onViewportChanged(widthDp: number, heightDp: number): void;
        }) => unknown;
      };
    };
  };
}

function readRegisteredBackendNames(runtime: AndroidRuntimeBridge | null): string[] {
  if (!runtime?.getRegisteredBackendNames) return [];
  try {
    const raw = runtime.getRegisteredBackendNames();
    const out: string[] = [];
    if (raw && typeof raw.length === 'number') {
      for (let i = 0; i < raw.length; i++) {
        const name = raw[i];
        if (typeof name === 'string' && name.length > 0) out.push(name);
      }
    }
    return out;
  } catch {
    return [];
  }
}

function logVerify(message: string, isError = false): void {
  const line = `[${VERIFY_TAG}] ${message}`;
  const g = globalThis as unknown as AndroidGlobalBindings;
  const androidLog = g.android?.util?.Log;
  if (androidLog) {
    if (isError) {
      androidLog.e(VERIFY_TAG, line);
    } else {
      androidLog.i(VERIFY_TAG, line);
    }
  }
  if (isError) {
    console.error(line);
  } else {
    console.log(line);
  }
}

export interface NsLayoutBenchmarkResult {
  readonly nodeCount: number;
  readonly sabCommands: number;
  readonly jsElapsedMs: number;
  readonly cmdsPerMs: number;
  readonly napiElapsedMs: number | null;
  readonly napiDrained: number;
  readonly isNativeUiBackend: boolean;
}

/**
 * Injectable Vue 3 host runtime context hiding `@ns-experiment/kernel`, MasonKit, and
 * `NsAndroidRuntime` behind `@ns-experiment/vue` while still allowing diagnostics
 * and benchmark screens to query live layout rects, SAB counters, and N-API timing.
 */
export interface NsVueHostContext {
  readonly kernel: Kernel;
  readonly ops: NsVueRendererOptions;
  readonly root: NsVueElement;
  readonly vueApp: NsVueApp | null;
  readonly androidRuntime: AndroidRuntimeBridge | null;
  readonly nativeAddon: NativeKernelAddon | null;
  /** True when UI frames flush in ONE single C11 N-API `ns_kernel_flush()` call. */
  readonly isNativeNapiBackend: boolean;
  readonly viewport: { width: number; height: number };
  readonly lastFlushMs: number;
  readonly lastFlushUs: number;
  readonly lastFlushed: number;
  readonly totalFlushed: number;
  readonly flushCount: number;
  getActiveNodeCount(): number;
  mount(rootComponent: Component, props?: Record<string, unknown>): NsVueApp;
  flush(): number;
  getRect(nodeId: NodeId): Rect;
  setViewport(width: number, height: number): number;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
  setBackHandler(handler: (() => void) | null): void;
  triggerBack(): boolean;
  registerAfterFlush(hook: (drained: number) => void): () => void;
  registerViewportListener(hook: (width: number, height: number) => void): () => void;
  runLayoutBenchmark(nodeCount: number): NsLayoutBenchmarkResult;
  destroy(): void;
}

export const NS_VUE_HOST_KEY: InjectionKey<NsVueHostContext> = Symbol('NS_VUE_HOST_CONTEXT');

/** Returns the active `NsVueHostContext` provided to the mounted Vue 3 component tree. */
export function useNsVueHost(): NsVueHostContext | null {
  return inject(NS_VUE_HOST_KEY, null);
}

export interface CreateNsVueHostContextOptions extends NsVueRendererConfig {
  viewport?: { width: number; height: number } | undefined;
  androidRuntime?: AndroidRuntimeBridge | null | undefined;
  nativeAddon?: NativeKernelAddon | null | undefined;
  kernel?: Kernel | undefined;
  /** Optional custom headless JS layout engine (DIP override; defaults to kernel headless layout). */
  layout?: LayoutEngine | null | undefined;
  /** Explicitly opt into or out of the single-call native C11 N-API UI backend. */
  useNativeUiBackend?: boolean | undefined;
  /** Automatically flush SAB commands after reactive Vue updates. Default: `true`. */
  autoFlush?: boolean | undefined;
  /** Optional hook invoked after every flush cycle. */
  onAfterFlush?: ((drained: number) => void) | undefined;
}

/**
 * Creates a self-contained `@ns-experiment/kernel` + MasonKit + Vue 3 host context.
 *
 * On Android when `globalThis.__nsExperimentNativeKernel` is installed, drives the native
 * Rust MasonKit Android View tree through **ONE single C11 N-API `ns_kernel_flush()`
 * call per frame** (`useNativeUiBackend: true`, zero JS->Java calls during rendering).
 * Falls back to `JsKernelBackend` in headless Node/Vitest tests when the native addon is absent.
 */
export function createNsVueHostContext(
  options: CreateNsVueHostContextOptions = {},
): NsVueHostContext {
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

  const viewport = { width: Math.round(initialWidth), height: Math.round(initialHeight) };
  const afterFlushHooks = new Set<(drained: number) => void>();
  const viewportHooks = new Set<(width: number, height: number) => void>();

  const shouldUseNativeUi =
    !options.kernel &&
    nativeAddon !== null &&
    (options.useNativeUiBackend ??
      (typeof nativeAddon.ns_kernel_create_ui === 'function' || androidRuntime !== null));

  let kernel: Kernel;
  if (options.kernel) {
    kernel = options.kernel;
  } else if (shouldUseNativeUi && nativeAddon) {
    // Single-call C11 N-API -> Rust MasonKit path: ZERO JS->Java calls during frame flushes
    kernel = createKernel({
      nativeAddon,
      useNativeUiBackend: true,
      capacity: 8192,
      slabCapacity: 256 * 1024,
    });
  } else {
    // Headless Node / Vitest fallback
    const bindings = androidRuntime ? createAndroidHostBindings(androidRuntime) : null;
    kernel = createKernel({
      layout: options.layout !== undefined ? options.layout : createDefaultLayoutEngine(),
      host: bindings?.host,
      widgets: bindings?.widgets,
      capacity: 8192,
      slabCapacity: 256 * 1024,
    });
  }

  const isNativeNapiBackend = kernel.backend.kind === 'napi';

  const ops = createNsVueRendererOptions(kernel, {
    customTags: options.customTags,
    onMutate: options.onMutate,
    onNodeClickableChange: (nodeId, clickable) => {
      androidRuntime?.setNodeClickable?.(nodeId, clickable);
      options.onNodeClickableChange?.(nodeId, clickable);
    },
  });

  const root = ops.createElement('view');
  setRoot(kernel, root.id);
  setStyleI32(kernel, root.id, StyleProp.DISPLAY, DisplayMode.FLEX);
  setStyleI32(kernel, root.id, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
  setStyleF32(kernel, root.id, StyleProp.WIDTH, viewport.width, StyleUnit.POINTS);
  setStyleF32(kernel, root.id, StyleProp.HEIGHT, viewport.height, StyleUnit.POINTS);
  setStyleF32(kernel, root.id, StyleProp.MIN_WIDTH, 0, StyleUnit.POINTS);
  setStyleF32(kernel, root.id, StyleProp.MIN_HEIGHT, 0, StyleUnit.POINTS);
  setWidgetStringProp(kernel, root.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'hidden');
  setWidgetStringProp(kernel, root.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'hidden');

  if (androidRuntime && !isNativeNapiBackend) {
    androidRuntime.setRootNodeId(root.id);
  }

  let mountedApp: NsVueApp | null = null;
  let currentBackHandler: (() => void) | null = null;
  let destroyed = false;

  const notifyAfterFlush = (drained: number): void => {
    for (const hook of [...afterFlushHooks]) {
      hook(drained);
    }
    options.onAfterFlush?.(drained);
  };

  const context: NsVueHostContext = {
    kernel,
    ops,
    root,
    get vueApp(): NsVueApp | null {
      return mountedApp;
    },
    androidRuntime,
    nativeAddon,
    isNativeNapiBackend,
    viewport,

    get lastFlushMs(): number {
      return mountedApp?.lastFlushMs ?? 0;
    },

    get lastFlushUs(): number {
      return mountedApp?.lastFlushUs ?? 0;
    },

    get lastFlushed(): number {
      return mountedApp?.lastFlushed ?? 0;
    },

    get totalFlushed(): number {
      return mountedApp?.totalFlushed ?? 0;
    },

    get flushCount(): number {
      return mountedApp?.flushCount ?? 0;
    },

    getActiveNodeCount(): number {
      return ops.getActiveNodeCount();
    },

    mount(rootComponent: Component, props?: Record<string, unknown>): NsVueApp {
      if (mountedApp) {
        mountedApp.unmount();
        mountedApp = null;
      }
      const vueApp = createNsVueApp(rootComponent, kernel, {
        ops,
        rootElement: root,
        viewport: { width: viewport.width, height: viewport.height },
        props,
        autoFlush: options.autoFlush ?? true,
        onAfterFlush: notifyAfterFlush,
      });
      vueApp.app.provide(NS_VUE_HOST_KEY, context);
      mountedApp = vueApp;
      vueApp.mount({ width: viewport.width, height: viewport.height });
      return vueApp;
    },

    flush(): number {
      if (destroyed) return 0;
      if (mountedApp) {
        return mountedApp.flush({ width: viewport.width, height: viewport.height });
      }
      computeLayout(kernel, root.id, viewport.width, viewport.height);
      const drained = flush(kernel);
      ops.flushClickableChanges();
      notifyAfterFlush(drained);
      return drained;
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
      setStyleF32(kernel, root.id, StyleProp.WIDTH, w, StyleUnit.POINTS);
      setStyleF32(kernel, root.id, StyleProp.HEIGHT, h, StyleUnit.POINTS);
      for (const hook of [...viewportHooks]) {
        hook(w, h);
      }
      return context.flush();
    },

    dispatchNodeEvent(
      nodeId: NodeId,
      eventName: string,
      event: unknown = { nodeId, eventName },
    ): boolean {
      if (destroyed) return false;
      return ops.dispatchNodeEvent(nodeId, eventName, event);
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
      };
      const JavaRunnable = g.java?.lang?.Runnable;
      const runnable = JavaRunnable
        ? new JavaRunnable({ run: invokeBack })
        : { run: invokeBack };
      androidRuntime.setBackPressListener(runnable);
    },

    triggerBack(): boolean {
      if (!currentBackHandler) return false;
      currentBackHandler();
      return true;
    },

    registerAfterFlush(hook: (drained: number) => void): () => void {
      afterFlushHooks.add(hook);
      return () => {
        afterFlushHooks.delete(hook);
      };
    },

    registerViewportListener(hook: (width: number, height: number) => void): () => void {
      viewportHooks.add(hook);
      return () => {
        viewportHooks.delete(hook);
      };
    },

    runLayoutBenchmark(nodeCount: number): NsLayoutBenchmarkResult {
      const now = (): number =>
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : Date.now();
      const width = Math.max(320, viewport.width);
      const height = Math.max(640, viewport.height);

      const populateAndFlush = (targetKernel: Kernel): number => {
        let total = 0;
        const bRoot = targetKernel.createNode(WidgetOpcode.VIEW);
        targetKernel.setStyleF32(bRoot, StyleProp.WIDTH, width, StyleUnit.POINTS);
        targetKernel.setStyleF32(bRoot, StyleProp.HEIGHT, height, StyleUnit.POINTS);
        targetKernel.setStyleF32(bRoot, StyleProp.GAP, 6, StyleUnit.POINTS);
        targetKernel.setRoot(bRoot);

        const rows = Math.max(1, Math.floor(nodeCount / 5));
        let created = 1;
        for (let r = 0; r < rows && created < nodeCount; r++) {
          const row = targetKernel.createNode(WidgetOpcode.VIEW);
          created++;
          targetKernel.setStyleI32(row, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
          targetKernel.setStyleF32(row, StyleProp.HEIGHT, 32, StyleUnit.POINTS);
          targetKernel.setStyleF32(row, StyleProp.GAP, 4, StyleUnit.POINTS);
          targetKernel.appendChild(bRoot, row);

          const cols = Math.min(4, nodeCount - created);
          for (let c = 0; c < cols; c++) {
            const cell = targetKernel.createNode(
              c % 2 === 0 ? WidgetOpcode.VIEW : WidgetOpcode.TEXT,
            );
            created++;
            targetKernel.setStyleF32(cell, StyleProp.FLEX_GROW, 1, StyleUnit.POINTS);
            targetKernel.setStyleF32(cell, StyleProp.HEIGHT, 28, StyleUnit.POINTS);
            targetKernel.appendChild(row, cell);
          }
          if (r > 0 && r % 60 === 0) {
            total += targetKernel.flush();
          }
        }
        targetKernel.computeLayout(bRoot, width, height);
        total += targetKernel.flush();
        return total;
      };

      const benchKernel = createKernel({
        layout: options.layout !== undefined ? options.layout : createDefaultLayoutEngine(),
        capacity: 8192,
        initialNodeId: 100000,
      });

      const t0 = now();
      let sabCommands = 0;
      try {
        sabCommands = populateAndFlush(benchKernel);
      } finally {
        benchKernel.destroy();
      }
      const jsElapsedMs = Math.max(0.01, now() - t0);
      const cmdsPerMs = Math.round(sabCommands / jsElapsedMs);

      let napiElapsedMs: number | null = null;
      let napiDrained = 0;
      if (nativeAddon) {
        // Off-screen real C11 N-API + Rust MasonKit layout benchmark (never steals Activity root)
        const napiKernel = createKernel({
          nativeAddon,
          useNativeUiBackend: false,
          capacity: 8192,
          initialNodeId: 200000,
        });
        const n0 = now();
        try {
          napiDrained = populateAndFlush(napiKernel);
        } finally {
          napiKernel.destroy();
        }
        napiElapsedMs = Math.max(0.01, now() - n0);
      }

      return {
        nodeCount,
        sabCommands,
        jsElapsedMs,
        cmdsPerMs,
        napiElapsedMs,
        napiDrained,
        isNativeUiBackend: isNativeNapiBackend,
      };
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
      if (mountedApp) {
        mountedApp.unmount();
        mountedApp = null;
      }
      ops.remove(root);
      flush(kernel);
      if (!options.kernel) {
        kernel.destroy();
      }
    },
  };

  if (androidRuntime) {
    // Wire Android UI & form control events -> Vue listeners
    const uiImpl = {
      onNodeEvent(nodeId: number, eventName: string): void {
        context.dispatchNodeEvent(toNodeId(nodeId), eventName);
      },
      onNodeValueEvent(nodeId: number, eventName: string, rawValue: string): void {
        const parsedValue: string | number | boolean =
          eventName === 'checkedChange'
            ? rawValue === 'true'
            : eventName === 'valueChange'
              ? Number(rawValue)
              : rawValue;
        context.dispatchNodeEvent(toNodeId(nodeId), eventName, {
          nodeId,
          eventName,
          value: parsedValue,
          text: rawValue,
          target: { value: parsedValue },
        });
      },
    };
    const UiListenerCtor = g.org?.nativescript?.experiment?.NsUiEventListener;
    androidRuntime.setUiEventListener?.(UiListenerCtor ? new UiListenerCtor(uiImpl) : uiImpl);

    // Wire Android safe-area viewport changes -> MasonKit root resize + flush
    const vpImpl = {
      onViewportChanged(widthDp: number, heightDp: number): void {
        if (widthDp > 0 && heightDp > 0) {
          context.setViewport(widthDp, heightDp);
        }
      },
    };
    const VpListenerCtor = g.org?.nativescript?.experiment?.NsViewportListener;
    androidRuntime.setViewportListener?.(VpListenerCtor ? new VpListenerCtor(vpImpl) : vpImpl);
  }

  return context;
}

let lastBootstrappedContext: NsVueHostContext | null = null;

/** Returns the most recently mounted `NsVueHostContext`. */
export function getActiveNsVueHostContext(): NsVueHostContext | null {
  return lastBootstrappedContext;
}

function verifyNativeNapiFlush(nativeAddon: NativeKernelAddon | null): boolean {
  if (!nativeAddon) return true;
  const nativeKernel = createKernel({
    nativeAddon,
    useNativeUiBackend: false,
    initialNodeId: 50000,
  });
  try {
    const root = nativeKernel.createNode(WidgetOpcode.VIEW);
    nativeKernel.setStyleF32(root, StyleProp.WIDTH, 360, StyleUnit.POINTS);
    nativeKernel.setStyleF32(root, StyleProp.HEIGHT, 640, StyleUnit.POINTS);
    nativeKernel.setRoot(root);
    nativeKernel.computeLayout(root, 360, 640);
    const drained = nativeKernel.flush();
    const rect = nativeKernel.getBoundingClientRect(root);
    return (
      drained === 5 &&
      Math.round(rect.width) === 360 &&
      Math.round(rect.height) === 640
    );
  } finally {
    nativeKernel.destroy();
  }
}

export interface RunNativeScriptVueAppOptions extends CreateNsVueHostContextOptions {
  /** Optional explicit host context (primarily for headless tests). */
  hostContext?: NsVueHostContext | undefined;
  /** Optional props passed to the root Vue component. */
  props?: Record<string, unknown> | undefined;
  /** Set true to run in headless Node/Vitest without an Android Activity. */
  headless?: boolean | undefined;
}

/**
 * Idiomatic NativeScript Vue 3 entry point hiding all `@ns-experiment/kernel`,
 * MasonKit, N-API, and `NsAndroidRuntime` plumbing behind `@ns-experiment/vue`.
 */
export function runNativeScriptVueApp(
  rootComponent: Component,
  options: RunNativeScriptVueAppOptions = {},
): NsVueHostContext | null {
  const g = globalThis as unknown as AndroidGlobalBindings;

  let androidRuntime: AndroidRuntimeBridge | null =
    options.hostContext?.androidRuntime ?? options.androidRuntime ?? null;
  if (!androidRuntime) {
    const nsApp = g.com?.tns?.NativeScriptApplication?.getInstance();
    const runtimeFactory = g.org?.nativescript?.experiment?.NsAndroidRuntime;
    if (nsApp && runtimeFactory) {
      androidRuntime = runtimeFactory.getInstance(nsApp);
    }
  }

  if (!androidRuntime && !options.headless && !options.hostContext) {
    // Non-Android module import (e.g. Vitest or build-time inspection): do not auto-boot.
    return null;
  }

  if (options.backend !== undefined) {
    setDefaultLayoutBackend(options.backend, androidRuntime);
  }

  const registeredBackends = readRegisteredBackendNames(androidRuntime);
  if (androidRuntime && !options.hostContext) {
    const napiOk = androidRuntime.installNapiBindings();
    const defaultBackendId = androidRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    logVerify(
      `BOOT napi_installed=${napiOk} backends=[${registeredBackends.join(',')}] defaultBackend=${defaultBackendId}`,
    );
  }

  const hostContext =
    options.hostContext ??
    createNsVueHostContext({
      ...options,
      backend: undefined,
      androidRuntime,
    });
  lastBootstrappedContext = hostContext;

  try {
    hostContext.mount(rootComponent, options.props);

    if (androidRuntime) {
      const rootRect = hostContext.getRect(hostContext.root.id);
      const nodeCount = hostContext.getActiveNodeCount();
      const mountRenderOk = androidRuntime.verifyRenderedTree();
      const mountOk = rootRect.width > 0 && rootRect.height > 0 && nodeCount > 1 && mountRenderOk;

      const backendLabel = hostContext.isNativeNapiBackend
        ? registeredBackends.length > 0
          ? `napi-${registeredBackends.join('+')}`
          : 'napi-native'
        : 'js-fallback';
      logVerify(
        `${mountOk ? 'PASS' : 'FAIL'} vue_mount ` +
          `backend=${backendLabel} ` +
          `root=${Math.round(rootRect.width)}x${Math.round(rootRect.height)} ` +
          `nodes=${nodeCount} drained=${hostContext.totalFlushed} ` +
          `flushUs=${hostContext.lastFlushUs}`,
        !mountOk,
      );

      const beforeCount = hostContext.flushCount;
      hostContext.flush();
      const flushOk = hostContext.flushCount > beforeCount && hostContext.totalFlushed > 0;
      logVerify(
        `${flushOk ? 'PASS' : 'FAIL'} vue_reactive_flush ` +
          `flushCount=${hostContext.flushCount} totalDrained=${hostContext.totalFlushed} ` +
          `flushUs=${hostContext.lastFlushUs}`,
        !flushOk,
      );

      const napiAvailable = hostContext.nativeAddon !== null;
      const napiFlushOk = verifyNativeNapiFlush(hostContext.nativeAddon);
      const nativeRenderVerified = androidRuntime.verifyRenderedTree();
      androidRuntime.emitVerificationLog(VERIFY_TAG);
      const nativeTreeOk = nativeRenderVerified && napiFlushOk;

      logVerify(
        `${nativeTreeOk ? 'PASS' : 'FAIL'} native_render_tree ` +
          `nodes=${nodeCount} backends=[${registeredBackends.join(',')}] ` +
          `napi=${napiAvailable} napi_ui=${hostContext.isNativeNapiBackend} napi_flush=${napiFlushOk}`,
        !nativeTreeOk,
      );

      const passed = mountOk && flushOk && nativeTreeOk;
      logVerify(`${passed ? 'PASS' : 'FAIL'} ALL_CHECKS_COMPLETE`, !passed);
    }

    return hostContext;
  } catch (err) {
    logVerify(
      `FAIL bootstrap_error ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
      true,
    );
    throw err;
  }
}
