import {
  createContext,
  createElement,
  useContext,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  DisplayMode,
  FlexDirection,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  createDefaultLayoutEngine,
  createKernel,
  decodeSlabUtf8,
  flush,
  getActiveWireRegistry,
  getDefaultLayoutBackendId,
  setDefaultLayoutBackend,
  setStyleF32,
  setStyleI32,
  setWidgetStringProp,
  syncWireRegistry,
  toNodeId,
  type HostAdapter,
  type Kernel,
  type LayoutBackendSpec,
  type LayoutEngine,
  type NativeKernelAddon,
  type NodeId,
  type Rect,
  type WidgetHandler,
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
  OP_WIDGET_BUTTON,
  OP_WIDGET_INPUT,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
};

export const VERIFY_TAG = 'NS_EXPERIMENT_REACT_ANDROID';
export const VERIFY_TAG_IOS = 'NS_EXPERIMENT_REACT_IOS';

/** Structural surface of Kotlin `org.nativescript.experiment.NsAndroidRuntime`. */
export interface AndroidRuntimeBridge {
  installNapiBindings(): boolean;
  attachRootContainer(activity: unknown): unknown;
  setRootNodeId(nodeId: number): void;
  createView(nodeId: number, widgetOpcode: number, flags: number): void;
  destroyView(nodeId: number): void;
  attachChild(parentId: number, childId: number, index: number): void;
  detachChild(parentId: number, childId: number): void;
  applyFrame(nodeId: number, x: number, y: number, width: number, height: number): void;
  dispatchHostOp(opcode: number, propId: number, nodeId: number, arg0: number, arg1: number): void;
  dispatchHostOpStr?: (opcode: number, propId: number, nodeId: number, value: string) => void;
  onWidgetProp(opcode: number, nodeId: number, propId: number, arg0: number, arg1: number): void;
  onWidgetStringPropStr(opcode: number, nodeId: number, propId: number, value: string): void;
  verifyRenderedTree(): boolean;
  snapshotStateJson(): string;
  emitVerificationLog(tag?: string): void;
  // Interactive UX methods
  getDensity?: () => number;
  getViewportWidthDp?: () => number;
  getViewportHeightDp?: () => number;
  updateViewportSizeDp?: (widthDp: number, heightDp: number) => void;
  setViewportListener?: (listener: unknown) => void;
  setUiEventListener?: (listener: unknown) => void;
  setNodeClickable?: (nodeId: number, clickable: boolean) => void;
  setBackPressListener?: (listener: unknown) => void;
  dispatchBackPressed?: () => boolean;
  setDefaultBackend?: (backendId: number) => void;
  getDefaultBackendId?: () => number;
  getRegisteredBackendNames?: () => readonly string[] | ArrayLike<string>;
  hasBackend?: (backendId: number) => boolean;
}

/** Structural surface of Swift/ObjC `@objc` `NsIosRuntime.shared`. */
export interface IosRuntimeBridge {
  installNapiBindings(): boolean;
  attachRootContainer(viewController: unknown): unknown;
  setRootNodeId(nodeId: number): void;
  getNativeView(nodeId: number): unknown;
  registerHostedView(view: unknown): number;
  releaseHostedView(handle: number): void;
  wireManifestJson(): string;
  getScale(): number;
  getViewportWidthPt(): number;
  getViewportHeightPt(): number;
  setUiEventListener(listener: unknown): void;
  setViewportListener(listener: unknown): void;
  setDefaultBackend(id: number): void;
  getRegisteredBackendNames(): readonly string[] | ArrayLike<string>;
  verifyRenderedTree(): boolean;
  snapshotStateJson(): string;
  emitVerificationLog(tag?: string): void;
  // Optional JS-fallback / parity helpers
  createView?: (nodeId: number, widgetOpcode: number, flags: number) => void;
  destroyView?: (nodeId: number) => void;
  attachChild?: (parentId: number, childId: number, index: number) => void;
  detachChild?: (parentId: number, childId: number) => void;
  applyFrame?: (nodeId: number, x: number, y: number, width: number, height: number) => void;
  dispatchHostOp?: (opcode: number, propId: number, nodeId: number, arg0: number, arg1: number) => void;
  dispatchHostOpStr?: (opcode: number, propId: number, nodeId: number, value: string) => void;
  onWidgetProp?: (opcode: number, nodeId: number, propId: number, arg0: number, arg1: number) => void;
  onWidgetStringPropStr?: (opcode: number, nodeId: number, propId: number, value: string) => void;
  getDefaultBackendId?: () => number;
  hasBackend?: (backendId: number) => boolean;
  setNodeClickable?: (nodeId: number, clickable: boolean) => void;
}

interface IosGlobalBindings {
  NsIosRuntime?: {
    shared?: IosRuntimeBridge | (() => IosRuntimeBridge | null | undefined);
  };
  NsIosUiEventListener?: new (impl: {
    onNodeEvent(nodeId: number, eventName: string): void;
    onNodeValueEvent(nodeId: number, eventName: string, value: string): void;
  }) => unknown;
  NsIosViewportListener?: new (impl: {
    onViewportChanged(widthPt: number, heightPt: number): void;
  }) => unknown;
}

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

function readRegisteredBackendNames(
  runtime: Pick<AndroidRuntimeBridge, 'getRegisteredBackendNames'> | null,
): string[] {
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

function resolveGlobalIosRuntime(g: IosGlobalBindings): IosRuntimeBridge | null {
  const raw = g.NsIosRuntime?.shared;
  if (typeof raw === 'function') {
    const resolved = raw();
    return resolved ?? null;
  }
  return raw ?? null;
}

function syncIosWireManifest(runtime: IosRuntimeBridge): void {
  if (getActiveWireRegistry() !== null || typeof runtime.wireManifestJson !== 'function') {
    return;
  }
  const raw = runtime.wireManifestJson();
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed !== '' && trimmed !== '{}') {
      syncWireRegistry(trimmed);
    }
  }
}

function logVerify(message: string, isError = false, tag = VERIFY_TAG): void {
  const line = `[${tag}] ${message}`;
  const g = globalThis as unknown as AndroidGlobalBindings;
  const androidLog = g.android?.util?.Log;
  if (androidLog && tag === VERIFY_TAG) {
    if (isError) {
      androidLog.e(tag, line);
    } else {
      androidLog.i(tag, line);
    }
  }
  if (isError) {
    console.error(line);
  } else {
    console.log(line);
  }
}

/**
 * Adapts `org.nativescript.experiment.NsAndroidRuntime` to `@ns-experiment/kernel`'s
 * `HostAdapter` + `WidgetHandler` contracts for View (`0xA0`), Text (`0xA1`),
 * Image (`0xA2`), Scroll (`0xA3`), Input (`0xA4`), Button (`0xAA`), Switch (`0xAB`),
 * and Slider (`0xAC`).
 *
 * Used only as the headless / JS fallback when the native C11 N-API UI kernel
 * (`ns_kernel_create_ui` / `ns_kernel_flush`) is not active.
 */
export function createAndroidHostBindings(runtime: AndroidRuntimeBridge): {
  host: HostAdapter;
  widgets: Record<number, WidgetHandler>;
} {
  const host: HostAdapter = {
    createView(nodeId, widgetOpcode, flags) {
      runtime.createView(nodeId, widgetOpcode, flags);
    },
    destroyView(nodeId) {
      runtime.destroyView(nodeId);
    },
    attachChild(parentId, childId, index) {
      runtime.attachChild(parentId, childId, index);
    },
    detachChild(parentId, childId) {
      runtime.detachChild(parentId, childId);
    },
    applyFrame(nodeId, rect) {
      runtime.applyFrame(nodeId, rect.x, rect.y, rect.width, rect.height);
    },
    dispatchOp(opcode, nodeId, propId, arg0, arg1, slabBytes) {
      if (slabBytes !== undefined) {
        runtime.dispatchHostOpStr?.(opcode, propId, nodeId, decodeSlabUtf8(slabBytes));
      } else {
        runtime.dispatchHostOp(opcode, propId, nodeId, arg0, arg1);
      }
    },
  };

  const makeWidgetHandler = (opcode: number): WidgetHandler => {
    return (nodeId, propId, arg0, arg1, slabBytes) => {
      if (slabBytes !== undefined) {
        runtime.onWidgetStringPropStr(opcode, nodeId, propId, decodeSlabUtf8(slabBytes));
      } else {
        runtime.onWidgetProp(opcode, nodeId, propId, arg0, arg1);
      }
    };
  };

  return {
    host,
    widgets: {
      [WidgetOpcode.VIEW]: makeWidgetHandler(WidgetOpcode.VIEW),
      [WidgetOpcode.TEXT]: makeWidgetHandler(WidgetOpcode.TEXT),
      [WidgetOpcode.IMAGE]: makeWidgetHandler(WidgetOpcode.IMAGE),
      [OP_WIDGET_SCROLL]: makeWidgetHandler(OP_WIDGET_SCROLL),
      [OP_WIDGET_INPUT]: makeWidgetHandler(OP_WIDGET_INPUT),
      [OP_WIDGET_BUTTON]: makeWidgetHandler(OP_WIDGET_BUTTON),
      [OP_WIDGET_SWITCH]: makeWidgetHandler(OP_WIDGET_SWITCH),
      [OP_WIDGET_SLIDER]: makeWidgetHandler(OP_WIDGET_SLIDER),
    },
  };
}

/**
 * Adapts Swift/ObjC `NsIosRuntime.shared` to `@ns-experiment/kernel`'s
 * `HostAdapter` + `WidgetHandler` contracts for View (`0xA0`), Text (`0xA1`),
 * Image (`0xA2`), Scroll (`0xA3`), Input (`0xA4`), Button (`0xAA`), Switch (`0xAB`),
 * and Slider (`0xAC`).
 *
 * Used only as the headless / JS fallback when the native C11 N-API UI kernel
 * (`ns_kernel_create_ui` / `ns_kernel_flush`) is not active.
 */
export function createIosHostBindings(runtime: IosRuntimeBridge): {
  host: HostAdapter;
  widgets: Record<number, WidgetHandler>;
} {
  const host: HostAdapter = {
    createView(nodeId, widgetOpcode, flags) {
      runtime.createView?.(nodeId, widgetOpcode, flags);
    },
    destroyView(nodeId) {
      runtime.destroyView?.(nodeId);
    },
    attachChild(parentId, childId, index) {
      runtime.attachChild?.(parentId, childId, index);
    },
    detachChild(parentId, childId) {
      runtime.detachChild?.(parentId, childId);
    },
    applyFrame(nodeId, rect) {
      runtime.applyFrame?.(nodeId, rect.x, rect.y, rect.width, rect.height);
    },
    dispatchOp(opcode, nodeId, propId, arg0, arg1, slabBytes) {
      if (slabBytes !== undefined) {
        runtime.dispatchHostOpStr?.(opcode, propId, nodeId, decodeSlabUtf8(slabBytes));
      } else {
        runtime.dispatchHostOp?.(opcode, propId, nodeId, arg0, arg1);
      }
    },
  };

  const makeWidgetHandler = (opcode: number): WidgetHandler => {
    return (nodeId, propId, arg0, arg1, slabBytes) => {
      if (slabBytes !== undefined) {
        runtime.onWidgetStringPropStr?.(opcode, nodeId, propId, decodeSlabUtf8(slabBytes));
      } else {
        runtime.onWidgetProp?.(opcode, nodeId, propId, arg0, arg1);
      }
    };
  };

  return {
    host,
    widgets: {
      [WidgetOpcode.VIEW]: makeWidgetHandler(WidgetOpcode.VIEW),
      [WidgetOpcode.TEXT]: makeWidgetHandler(WidgetOpcode.TEXT),
      [WidgetOpcode.IMAGE]: makeWidgetHandler(WidgetOpcode.IMAGE),
      [OP_WIDGET_SCROLL]: makeWidgetHandler(OP_WIDGET_SCROLL),
      [OP_WIDGET_INPUT]: makeWidgetHandler(OP_WIDGET_INPUT),
      [OP_WIDGET_BUTTON]: makeWidgetHandler(OP_WIDGET_BUTTON),
      [OP_WIDGET_SWITCH]: makeWidgetHandler(OP_WIDGET_SWITCH),
      [OP_WIDGET_SLIDER]: makeWidgetHandler(OP_WIDGET_SLIDER),
    },
  };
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
  setBackHandler(handler: (() => void) | null): void;
  triggerBack(): boolean;
  registerAfterFlush(hook: (drained: number) => void): () => void;
  registerViewportListener(hook: (width: number, height: number) => void): () => void;
  /**
   * Registers a direct listener for native `NsUiEventListener.onNodeValueEvent` callbacks
   * targeting a dynamic widget `nodeId` (e.g. `ns/CollectionView` `itemTap` / `itemAction` / `loadMoreItems`).
   */
  registerNodeValueListener(
    nodeId: NodeId | number,
    listener: (eventName: string, rawValue: string) => void,
  ): () => void;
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
 *
 * On Android when `globalThis.__nsExperimentNativeKernel` is installed, drives the native
 * Rust MasonKit Android View tree through **ONE single C11 N-API `ns_kernel_flush()`
 * call per frame** (`useNativeUiBackend: true`, zero JS->Java calls during render commits).
 * Falls back to `JsKernelBackend` only in headless Node/Vitest tests when the native addon is absent.
 */
export function createNsReactHostContext(
  options: CreateNsReactHostContextOptions = {},
): NsReactHostContext {
  const g = globalThis as unknown as AndroidGlobalBindings & IosGlobalBindings;
  const androidRuntime = options.androidRuntime ?? null;
  const iosRuntime = androidRuntime ? null : (options.iosRuntime ?? null);
  const nativeAddon = options.nativeAddon ?? g.__nsExperimentNativeKernel ?? null;

  if (options.backend !== undefined) {
    const resolvedBackendId = setDefaultLayoutBackend(options.backend, androidRuntime);
    if (iosRuntime && typeof iosRuntime.setDefaultBackend === 'function') {
      iosRuntime.setDefaultBackend(resolvedBackendId);
    }
  }

  const initialWidth =
    options.viewport?.width ??
    (androidRuntime?.getViewportWidthDp && androidRuntime.getViewportWidthDp() > 0
      ? androidRuntime.getViewportWidthDp()
      : iosRuntime && iosRuntime.getViewportWidthPt() > 0
        ? iosRuntime.getViewportWidthPt()
        : 393);
  const initialHeight =
    options.viewport?.height ??
    (androidRuntime?.getViewportHeightDp && androidRuntime.getViewportHeightDp() > 0
      ? androidRuntime.getViewportHeightDp()
      : iosRuntime && iosRuntime.getViewportHeightPt() > 0
        ? iosRuntime.getViewportHeightPt()
        : 800);

  const viewport = { width: Math.round(initialWidth), height: Math.round(initialHeight) };
  const afterFlushHooks = new Set<(drained: number) => void>();
  const viewportHooks = new Set<(width: number, height: number) => void>();
  const nodeValueListeners = new Map<number, (eventName: string, rawValue: string) => void>();

  const shouldUseNativeUi =
    !options.kernel &&
    nativeAddon !== null &&
    (options.useNativeUiBackend ??
      (typeof nativeAddon.ns_kernel_create_ui === 'function' ||
        androidRuntime !== null ||
        iosRuntime !== null));

  let kernel: Kernel;
  if (options.kernel) {
    kernel = options.kernel;
  } else if (shouldUseNativeUi && nativeAddon) {
    kernel = createKernel({
      nativeAddon,
      useNativeUiBackend: true,
      capacity: 8192,
      slabCapacity: 256 * 1024,
    });
  } else {
    const bindings = androidRuntime
      ? createAndroidHostBindings(androidRuntime)
      : iosRuntime
        ? createIosHostBindings(iosRuntime)
        : null;
    kernel = createKernel({
      layout: options.layout !== undefined ? options.layout : createDefaultLayoutEngine(),
      host: bindings?.host,
      widgets: bindings?.widgets,
      capacity: 8192,
      slabCapacity: 256 * 1024,
    });
  }

  const isNativeNapiBackend = kernel.backend.kind === 'napi';

  const reactRoot = createNsReactRoot(kernel, {
    viewport,
    concurrent: options.concurrent,
    customTags: options.customTags,
    onNodeClickableChange: (nodeId, clickable) => {
      androidRuntime?.setNodeClickable?.(nodeId, clickable);
      iosRuntime?.setNodeClickable?.(nodeId, clickable);
      options.onNodeClickableChange?.(nodeId, clickable);
    },
    onAfterFlush: (drained) => {
      for (const hook of [...afterFlushHooks]) {
        hook(drained);
      }
      options.onAfterFlush?.(drained);
    },
  });

  const { hostConfig } = reactRoot;
  const root = reactRoot.container.root;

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
  } else if (iosRuntime) {
    iosRuntime.setRootNodeId(root.id);
  }

  let currentBackHandler: (() => void) | null = null;
  let destroyed = false;

  const context: NsReactHostContext = {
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
      return kernel.getBoundingClientRect(nodeId);
    },

    setViewport(width: number, height: number): number {
      if (destroyed) return 0;
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      if (w === viewport.width && h === viewport.height) return 0;
      viewport.width = w;
      viewport.height = h;
      reactRoot.container.viewport = viewport;
      setStyleF32(kernel, root.id, StyleProp.WIDTH, w, StyleUnit.POINTS);
      setStyleF32(kernel, root.id, StyleProp.HEIGHT, h, StyleUnit.POINTS);
      reactRoot.flushSync(() => {
        for (const hook of [...viewportHooks]) {
          hook(w, h);
        }
      });
      return reactRoot.flush();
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
      if (handled) {
        reactRoot.flush();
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
        reactRoot.flushSync(() => {
          fn();
        });
        reactRoot.flush();
      };
      const JavaRunnable = g.java?.lang?.Runnable;
      const runnable = JavaRunnable ? new JavaRunnable({ run: invokeBack }) : { run: invokeBack };
      androidRuntime.setBackPressListener(runnable);
    },

    triggerBack(): boolean {
      if (!currentBackHandler) return false;
      const fn = currentBackHandler;
      reactRoot.flushSync(() => {
        fn();
      });
      reactRoot.flush();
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

    registerNodeValueListener(
      nodeId: NodeId | number,
      listener: (eventName: string, rawValue: string) => void,
    ): () => void {
      const key = Number(nodeId);
      nodeValueListeners.set(key, listener);
      return () => {
        if (nodeValueListeners.get(key) === listener) {
          nodeValueListeners.delete(key);
        }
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
      iosRuntime?.setUiEventListener(null);
      iosRuntime?.setViewportListener(null);
      afterFlushHooks.clear();
      viewportHooks.clear();
      nodeValueListeners.clear();
      reactRoot.unmount();
      hostConfig.detachDeletedInstance(root);
      flush(kernel);
      const ctxInternal = NsReactHostReactContext as unknown as {
        _currentRenderer?: unknown;
        _currentRenderer2?: unknown;
      };
      ctxInternal._currentRenderer = null;
      ctxInternal._currentRenderer2 = null;
      if (!options.kernel) {
        kernel.destroy();
      }
    },
  };

  if (androidRuntime || iosRuntime) {
    // Wire native UI & form control events -> React handlers + immediate flushSync commit
    const uiImpl = {
      onNodeEvent(nodeId: number, eventName: string): void {
        context.dispatchNodeEvent(toNodeId(nodeId), eventName);
      },
      onNodeValueEvent(nodeId: number, eventName: string, rawValue: string): void {
        const direct = nodeValueListeners.get(Number(nodeId));
        if (direct) {
          reactRoot.flushSync(() => {
            direct(eventName, rawValue);
          });
          reactRoot.flush();
          return;
        }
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
    const vpImpl = {
      onViewportChanged(width: number, height: number): void {
        if (width > 0 && height > 0) {
          context.setViewport(width, height);
        }
      },
    };

    if (androidRuntime) {
      const UiListenerCtor = g.org?.nativescript?.experiment?.NsUiEventListener;
      androidRuntime.setUiEventListener?.(UiListenerCtor ? new UiListenerCtor(uiImpl) : uiImpl);
      const VpListenerCtor = g.org?.nativescript?.experiment?.NsViewportListener;
      androidRuntime.setViewportListener?.(VpListenerCtor ? new VpListenerCtor(vpImpl) : vpImpl);
    } else if (iosRuntime) {
      const IosUiListenerCtor = g.NsIosUiEventListener;
      iosRuntime.setUiEventListener(IosUiListenerCtor ? new IosUiListenerCtor(uiImpl) : uiImpl);
      const IosVpListenerCtor = g.NsIosViewportListener;
      iosRuntime.setViewportListener(IosVpListenerCtor ? new IosVpListenerCtor(vpImpl) : vpImpl);
    }
  }

  lastActiveReactHostContext = context;
  return context;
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

export function attachActivityRootContainer(
  runtime: AndroidRuntimeBridge,
  activity: unknown,
): void {
  const container = runtime.attachRootContainer(activity) as
    | {
        setFitsSystemWindows?: (fits: boolean) => void;
        addOnLayoutChangeListener?: (listener: unknown) => void;
        getWidth?: () => number;
        getHeight?: () => number;
        getPaddingLeft?: () => number;
        getPaddingRight?: () => number;
        getPaddingTop?: () => number;
        getPaddingBottom?: () => number;
        _nsViewportListener?: unknown;
      }
    | null
    | undefined;
  if (!container) return;
  try {
    container.setFitsSystemWindows?.(true);
  } catch {
    // Ignore on headless mocks.
  }
  const updateViewportFromView = (v: any): void => {
    try {
      const w = Number(v?.getWidth?.() ?? v?.width ?? 0);
      const h = Number(v?.getHeight?.() ?? v?.height ?? 0);
      const pl = Number(v?.getPaddingLeft?.() ?? v?.paddingLeft ?? 0);
      const pr = Number(v?.getPaddingRight?.() ?? v?.paddingRight ?? 0);
      const pt = Number(v?.getPaddingTop?.() ?? v?.paddingTop ?? 0);
      const pb = Number(v?.getPaddingBottom?.() ?? v?.paddingBottom ?? 0);
      const usableW = w - pl - pr;
      const usableH = h - pt - pb;
      if (usableW > 0 && usableH > 0) {
        const density = Math.max(1, Number(runtime.getDensity?.() ?? 1));
        runtime.updateViewportSizeDp?.(usableW / density, usableH / density);
      }
    } catch {
      // Ignore layout measurement failures on mocked hosts.
    }
  };
  try {
    const g = globalThis as unknown as {
      android?: {
        view?: {
          View?: {
            OnLayoutChangeListener?: new (impl: {
              onLayoutChange(v: unknown): void;
            }) => unknown;
          };
        };
      };
    };
    const ListenerCtor = g.android?.view?.View?.OnLayoutChangeListener;
    if (typeof container.addOnLayoutChangeListener === 'function' && typeof ListenerCtor === 'function') {
      const listener = new ListenerCtor({
        onLayoutChange(v: unknown) {
          updateViewportFromView(v);
        },
      });
      container._nsViewportListener = listener;
      container.addOnLayoutChangeListener(listener);
    }
  } catch {
    // Ignore when View.OnLayoutChangeListener proxy is unavailable.
  }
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
    iosRuntime = options.iosRuntime ?? resolveGlobalIosRuntime(g);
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
      const flushOk =
        hostContext.hostConfig.flushCount > 0 && hostContext.totalFlushed > 0;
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
