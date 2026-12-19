import { ensureNativeAngularGlobals } from './ensure-runtime.js';
import {
  APP_ID,
  ApplicationRef,
  DOCUMENT,
  ErrorHandler,
  NgModuleRef,
  PLATFORM_ID,
  RendererFactory2,
  Sanitizer,
  createComponent,
  createEnvironmentInjector,
  ɵINJECTOR_SCOPE,
  ɵinternalCreateApplication,
  type ApplicationConfig,
  type ComponentRef,
  type EnvironmentInjector,
  type EnvironmentProviders,
  type Provider,
  type Type,
} from '@angular/core';
import {
  DisplayMode,
  FlexDirection,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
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
  type LayoutBackendSpec,
  type LayoutEngine,
  type NativeKernelAddon,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  MASON_VIEW_STYLE_PROPS,
  NS_HOST_CONTEXT,
  createAndroidHostBindings,
  type AndroidRuntimeBridge,
  type NsHostContext,
  type NsLayoutBenchmarkResult,
} from './context.js';
import {
  NsAngularRenderer,
  NsAngularRendererFactory,
  NsNativeSanitizer,
  type NsAngularNode,
  type NsAngularRendererOptions,
} from './renderer.js';

export const VERIFY_TAG = 'NS_EXPERIMENT_ANGULAR_ANDROID';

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
        NsViewportListener?: new (impl: { onViewportChanged(widthDp: number, heightDp: number): void }) => unknown;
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

function createZeroDomDocumentStub(root: NsAngularNode): Record<string, unknown> {
  return {
    head: null,
    body: root,
    location: {
      href: 'ns://localhost/',
      protocol: 'ns:',
      host: 'localhost',
      hostname: 'localhost',
      port: '',
      pathname: '/',
      search: '',
      hash: '',
    },
    querySelector: () => root,
    querySelectorAll: () => [],
    getElementsByTagName: () => [],
    createElement: () => ({ style: {} }),
    createComment: () => ({}),
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

export interface CreateNsHostContextOptions extends NsAngularRendererOptions {
  viewport?: { width: number; height: number } | undefined;
  androidRuntime?: AndroidRuntimeBridge | null | undefined;
  nativeAddon?: NativeKernelAddon | null | undefined;
  kernel?: Kernel | undefined;
  /** Optional custom headless JS layout engine (DIP override; defaults to kernel headless layout). */
  layout?: LayoutEngine | null | undefined;
  /** Explicitly opt into or out of the single-call native C11 N-API UI backend. */
  useNativeUiBackend?: boolean | undefined;
}

/**
 * Creates a self-contained `@ns-experiment/kernel` + MasonKit + `NsAngularRendererFactory`
 * host context.
 *
 * On Android when `globalThis.__nsExperimentNativeKernel` is installed, drives the native
 * Rust MasonKit Android View tree through **ONE single C11 N-API `ns_kernel_flush()`
 * call per frame** (`useNativeUiBackend: true`, zero JS->Java calls during change
 * detection!). Falls back to `JsKernelBackend` only in headless Node/Vitest tests
 * when the native N-API addon is absent.
 */
export function createNsHostContext(options: CreateNsHostContextOptions = {}): NsHostContext {
  ensureNativeAngularGlobals();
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
    // Single-call C11 N-API -> Rust MasonKit path: ZERO JS->Java calls during change detection!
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

  const factory = new NsAngularRendererFactory(kernel, {
    customTags: options.customTags,
    onNodeClickableChange: (nodeId, clickable) => {
      androidRuntime?.setNodeClickable?.(nodeId, clickable);
      options.onNodeClickableChange?.(nodeId, clickable);
    },
    onAfterFlush: (drained) => {
      for (const hook of [...afterFlushHooks]) {
        hook(drained);
      }
      options.onAfterFlush?.(drained);
    },
  });

  const renderer = factory.createRenderer(null, null);
  const root = renderer.createElement('view');
  renderer.setRootHostNode(root);

  setRoot(kernel, root.id);
  factory.setViewport(root.id, viewport.width, viewport.height);
  setStyleI32(kernel, root.id, StyleProp.DISPLAY, DisplayMode.FLEX);
  setStyleI32(kernel, root.id, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
  setStyleF32(kernel, root.id, StyleProp.WIDTH, viewport.width, StyleUnit.POINTS);
  setStyleF32(kernel, root.id, StyleProp.HEIGHT, viewport.height, StyleUnit.POINTS);
  setStyleF32(kernel, root.id, StyleProp.MIN_WIDTH, 0, StyleUnit.POINTS);
  setStyleF32(kernel, root.id, StyleProp.MIN_HEIGHT, 0, StyleUnit.POINTS);
  setWidgetStringProp(kernel, root.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'hidden');
  setWidgetStringProp(kernel, root.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'hidden');

  // In native N-API UI mode, OP_SET_ROOT inside the SAB ring mounts the root inside C11 flush.
  if (androidRuntime && !isNativeNapiBackend) {
    androidRuntime.setRootNodeId(root.id);
  }

  let currentBackHandler: (() => void) | null = null;
  let destroyed = false;

  const context: NsHostContext = {
    kernel,
    factory,
    renderer,
    root,
    androidRuntime,
    nativeAddon,
    isNativeNapiBackend,
    viewport,
    get lastFlushMs(): number {
      return factory.lastFlushMs;
    },
    get lastFlushUs(): number {
      return factory.lastFlushUs;
    },
    appRef: null,

    getRect(nodeId: NodeId) {
      return kernel.getBoundingClientRect(nodeId);
    },

    setViewport(width: number, height: number): number {
      if (destroyed) return 0;
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      if (w === viewport.width && h === viewport.height) return 0;
      viewport.width = w;
      viewport.height = h;
      factory.setViewport(root.id, w, h);
      setStyleF32(kernel, root.id, StyleProp.WIDTH, w, StyleUnit.POINTS);
      setStyleF32(kernel, root.id, StyleProp.HEIGHT, h, StyleUnit.POINTS);
      for (const hook of [...viewportHooks]) {
        hook(w, h);
      }
      if (context.appRef) {
        context.appRef.tick();
        return factory.lastFlushed;
      }
      return factory.end();
    },

    dispatchNodeEvent(
      nodeId: NodeId,
      eventName: string,
      event: unknown = { nodeId, eventName },
    ): boolean {
      if (destroyed) return false;
      const handled = renderer.dispatchNodeEvent(nodeId, eventName, event);
      if (handled && context.appRef) {
        context.appRef.tick();
      }
      return handled;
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
        context.appRef?.tick();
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
      context.appRef?.tick();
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
        // Off-screen real C11 N-API + Rust MasonKit layout benchmark (never steals Activity root!)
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
      context.appRef?.destroy();
      context.appRef = null;
      renderer.destroyNode(root);
      flush(kernel);
      if (!options.kernel) {
        kernel.destroy();
      }
    },
  };

  if (androidRuntime) {
    // Wire Android UI & form control events -> Angular listeners + change detection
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

    // Wire Android safe-area viewport changes -> MasonKit root resize + tick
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

// Active host context staged by `runNativeScriptAngularApp()` for `bootstrapApplication()`.
let pendingHostContext: NsHostContext | null = null;
let lastBootstrappedContext: NsHostContext | null = null;

/** Returns the most recently bootstrapped `NsHostContext` (useful in tests & diagnostics). */
export function getActiveNsHostContext(): NsHostContext | null {
  return lastBootstrappedContext;
}

export interface NativeScriptApplicationConfig extends ApplicationConfig {
  /** Optional explicit host context (primarily for headless tests). */
  hostContext?: NsHostContext | undefined;
}

/**
 * Bootstraps a real standalone Angular 22 root component onto `@ns-experiment/kernel`
 * + MasonKit + `NsAndroidRuntime` (or a headless host in tests), with real
 * `ApplicationRef`, `provideZonelessChangeDetection()`, and `@angular/router`.
 */
export async function bootstrapApplication<T>(
  rootComponent: Type<T>,
  config?: NativeScriptApplicationConfig,
): Promise<ApplicationRef> {
  ensureNativeAngularGlobals();
  const hostContext =
    config?.hostContext ?? pendingHostContext ?? createNsHostContext();
  if (pendingHostContext === hostContext) {
    pendingHostContext = null;
  }
  lastBootstrappedContext = hostContext;

  const userProviders = config?.providers ?? [];

  const appRef = await ɵinternalCreateApplication({
    rootComponent,
    platformProviders: [{ provide: PLATFORM_ID, useValue: 'nativescript' }],
    appProviders: [
      { provide: ɵINJECTOR_SCOPE, useValue: 'root' },
      { provide: APP_ID, useValue: 'ns-experiment' },
      { provide: NS_HOST_CONTEXT, useValue: hostContext },
      { provide: DOCUMENT, useValue: createZeroDomDocumentStub(hostContext.root) },
      { provide: RendererFactory2, useValue: hostContext.factory },
      { provide: Sanitizer, useValue: new NsNativeSanitizer() },
      { provide: ErrorHandler, useValue: new ErrorHandler() },
      ...userProviders,
    ],
  });

  hostContext.appRef = appRef;
  // Wait for Angular initial navigation & pending microtasks to settle, then flush layout & SAB.
  await appRef.whenStable();
  appRef.tick();
  if (hostContext.factory.endCount === 0) {
    hostContext.factory.end();
  }

  return appRef;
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

export interface RunNativeScriptAngularAppOptions {
  appModuleBootstrap: () => Promise<ApplicationRef | NgModuleRef<unknown>>;
  /** Optional default layout backend (`'standard'`, `'mason'`, `'yoga'`, or numeric ID). */
  backend?: LayoutBackendSpec | undefined;
  /** Optional explicit Android runtime override (primarily for tests). */
  androidRuntime?: AndroidRuntimeBridge | null | undefined;
  /** Optional explicit N-API addon override (primarily for tests). */
  nativeAddon?: NativeKernelAddon | null | undefined;
  /** Optional explicit viewport override. */
  viewport?: { width: number; height: number } | undefined;
  /** Set true to run in headless Node/Vitest without an Android Activity. */
  headless?: boolean | undefined;
}

/**
 * Idiomatic NativeScript Angular entry point hiding all `@ns-experiment/kernel`,
 * MasonKit, N-API, and `NsAndroidRuntime` plumbing behind `@nativescript/angular`.
 */
export function runNativeScriptAngularApp(
  options: RunNativeScriptAngularAppOptions,
): Promise<ApplicationRef | NgModuleRef<unknown> | void> {
  ensureNativeAngularGlobals();
  const g = globalThis as unknown as AndroidGlobalBindings;

  let androidRuntime: AndroidRuntimeBridge | null = options.androidRuntime ?? null;
  if (!androidRuntime) {
    const nsApp = g.com?.tns?.NativeScriptApplication?.getInstance();
    const runtimeFactory = g.org?.nativescript?.experiment?.NsAndroidRuntime;
    if (nsApp && runtimeFactory) {
      androidRuntime = runtimeFactory.getInstance(nsApp);
    }
  }

  if (!androidRuntime && !options.headless) {
    // Non-Android module import (e.g. Vitest or build-time inspection): do not auto-boot.
    return Promise.resolve();
  }

  if (options.backend !== undefined) {
    setDefaultLayoutBackend(options.backend, androidRuntime);
  }

  const registeredBackends = readRegisteredBackendNames(androidRuntime);
  if (androidRuntime) {
    const napiOk = androidRuntime.installNapiBindings();
    const defaultBackendId = androidRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    logVerify(
      `BOOT napi_installed=${napiOk} backends=[${registeredBackends.join(',')}] defaultBackend=${defaultBackendId}`,
    );
  }

  const hostContext = createNsHostContext({
    androidRuntime,
    nativeAddon: options.nativeAddon,
    viewport: options.viewport,
  });
  pendingHostContext = hostContext;

  return Promise.resolve()
    .then(() => options.appModuleBootstrap())
    .then((result) => {
      const appRef = result instanceof ApplicationRef ? result : hostContext.appRef;
      if (appRef) {
        hostContext.appRef = appRef;
        appRef.tick();
      }

      if (androidRuntime) {
        const rootRect = hostContext.getRect(hostContext.root.id);
        const nodeCount = hostContext.renderer.getActiveNodeCount();
        const mountRenderOk = androidRuntime.verifyRenderedTree();
        const mountOk = rootRect.width > 0 && rootRect.height > 0 && nodeCount > 1 && mountRenderOk;

        const backendLabel = hostContext.isNativeNapiBackend
          ? registeredBackends.length > 0
            ? `napi-${registeredBackends.join('+')}`
            : 'napi-native'
          : 'js-fallback';
        logVerify(
          `${mountOk ? 'PASS' : 'FAIL'} angular_mount ` +
            `backend=${backendLabel} ` +
            `root=${Math.round(rootRect.width)}x${Math.round(rootRect.height)} ` +
            `nodes=${nodeCount} drained=${hostContext.factory.totalFlushed} ` +
            `flushUs=${hostContext.lastFlushUs}`,
          !mountOk,
        );

        const beforeCount = hostContext.factory.endCount;
        hostContext.factory.end();
        const signalOk =
          hostContext.factory.endCount > beforeCount && hostContext.factory.totalFlushed > 0;
        logVerify(
          `${signalOk ? 'PASS' : 'FAIL'} angular_signal_update ` +
            `endCount=${hostContext.factory.endCount} totalDrained=${hostContext.factory.totalFlushed} ` +
            `flushUs=${hostContext.lastFlushUs}`,
          !signalOk,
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

        const passed = mountOk && signalOk && nativeTreeOk;
        logVerify(`${passed ? 'PASS' : 'FAIL'} ALL_CHECKS_COMPLETE`, !passed);
      }

      return result;
    })
    .catch((err) => {
      logVerify(`FAIL bootstrap_error ${err instanceof Error ? err.stack ?? err.message : String(err)}`, true);
      throw err;
    });
}

/* ============================================================================
 * Low-level direct `bootstrapNsAngular` API (preserved for backwards compat)
 * ============================================================================ */

export interface BootstrapNsAngularOptions extends NsAngularRendererOptions {
  viewport?: { width: number; height: number } | undefined;
  hostElement?: NsAngularNode | undefined;
  hostTag?: string | undefined;
  providers?: ReadonlyArray<Provider | EnvironmentProviders> | undefined;
  parentInjector?: EnvironmentInjector | null | undefined;
}

export interface NsAngularApplication<T = unknown> {
  readonly componentRef: ComponentRef<T>;
  readonly instance: T;
  readonly root: NsAngularNode;
  readonly factory: NsAngularRendererFactory;
  readonly renderer: NsAngularRenderer;
  readonly injector: EnvironmentInjector;
  tick(): number;
  setViewport(width: number, height: number): number;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
  destroy(): void;
}

/**
 * Low-level synchronous standalone component bootstrap onto an explicit `@ns-experiment/kernel`
 * instance (no `ApplicationRef` / router required).
 */
export function bootstrapNsAngular<T>(
  rootComponent: Type<T>,
  kernel: Kernel,
  options: BootstrapNsAngularOptions = {},
): NsAngularApplication<T> {
  ensureNativeAngularGlobals();
  const factory = new NsAngularRendererFactory(kernel, options);
  const renderer = factory.createRenderer(null, null);
  const root = options.hostElement ?? renderer.createElement(options.hostTag ?? 'view');

  setRoot(kernel, root.id);
  if (options.viewport) {
    factory.setViewport(root.id, options.viewport.width, options.viewport.height);
    if (!options.hostElement) {
      setStyleI32(kernel, root.id, StyleProp.DISPLAY, DisplayMode.FLEX);
      setStyleI32(kernel, root.id, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
      setStyleF32(kernel, root.id, StyleProp.WIDTH, options.viewport.width, StyleUnit.POINTS);
      setStyleF32(kernel, root.id, StyleProp.HEIGHT, options.viewport.height, StyleUnit.POINTS);
    }
  }

  const providers: Array<Provider | EnvironmentProviders> = [
    { provide: DOCUMENT, useValue: createZeroDomDocumentStub(root) },
    { provide: RendererFactory2, useValue: factory },
    { provide: Sanitizer, useValue: new NsNativeSanitizer() },
    { provide: ErrorHandler, useValue: new ErrorHandler() },
    ...(options.providers ?? []),
  ];

  const injector = createEnvironmentInjector(
    providers,
    (options.parentInjector ?? null) as unknown as EnvironmentInjector,
  );
  const componentRef = createComponent(rootComponent, {
    environmentInjector: injector,
    hostElement: root as unknown as Element,
  });

  let destroyed = false;

  const tick = (): number => {
    if (destroyed) return 0;
    const before = factory.endCount;
    componentRef.changeDetectorRef.detectChanges();
    if (factory.endCount === before) {
      return factory.end();
    }
    return factory.lastFlushed;
  };

  tick();

  const setViewport = (width: number, height: number): number => {
    if (destroyed) return 0;
    factory.setViewport(root.id, width, height);
    setStyleF32(kernel, root.id, StyleProp.WIDTH, width, StyleUnit.POINTS);
    setStyleF32(kernel, root.id, StyleProp.HEIGHT, height, StyleUnit.POINTS);
    return tick();
  };

  const dispatchNodeEvent = (
    nodeId: NodeId,
    eventName: string,
    event: unknown = { nodeId, eventName },
  ): boolean => {
    if (destroyed) return false;
    const handled = renderer.dispatchNodeEvent(nodeId, eventName, event);
    if (handled) {
      tick();
    }
    return handled;
  };

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    componentRef.destroy();
    injector.destroy();
    renderer.destroyNode(root);
    flush(kernel);
  };

  return {
    componentRef,
    instance: componentRef.instance,
    root,
    factory,
    renderer,
    injector,
    tick,
    setViewport,
    dispatchNodeEvent,
    destroy,
  };
}
