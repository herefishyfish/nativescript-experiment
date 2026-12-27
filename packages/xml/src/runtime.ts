import {
  createIosHostBindings,
  createKernelHostRuntime,
  logVerify as hostLogVerify,
  nowMs,
  readRegisteredBackendNames,
  resolveAndroidRuntime,
  resolveIosRuntime,
  syncIosWireManifest,
  verifyNativeNapiFlush,
  type AnimationEventListener,
  type IosRuntimeBridge,
  type NodeValueEventListener,
  type NsLayoutBenchmarkResult,
} from '@ns-experiment/host';
import {
  computeLayout,
  flush,
  getDefaultLayoutBackendId,
  setDefaultLayoutBackend,
  setRoot,
  type Kernel,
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
  createAndroidHostBindings,
  type AndroidRuntimeBridge,
} from './constants.js';
import { NsXmlFrame, type NsXmlPage } from './navigation.js';
import { parseXml } from './parser.js';
import {
  getCompiledModuleAssets,
  normalizeXmlModuleName,
  resolveXmlModule,
  type XmlCodeBehindExports,
} from './registry.js';
import {
  NsXmlElement,
  NsXmlRenderer,
  type MountedXmlTree,
  type NsXmlRendererConfig,
} from './renderer.js';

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
  createAndroidHostBindings,
  createIosHostBindings,
  type AndroidRuntimeBridge,
  type IosRuntimeBridge,
  type NsLayoutBenchmarkResult,
};

export const VERIFY_TAG = 'NS_EXPERIMENT_XML_ANDROID';
export const VERIFY_TAG_IOS = 'NS_EXPERIMENT_XML_IOS';

function logVerify(message: string, isError = false, tag = VERIFY_TAG): void {
  hostLogVerify(tag, message, isError);
}

export type NsXmlAppEntry =
  | string
  | {
      readonly moduleName: string;
      readonly context?: unknown;
      readonly clearHistory?: boolean | undefined;
    }
  | {
      readonly xml: string;
      readonly bindingContext?: unknown;
      readonly css?: string | undefined;
      readonly codeBehind?: XmlCodeBehindExports | undefined;
    };

export interface NsXmlHostContext {
  readonly kernel: Kernel;
  readonly renderer: NsXmlRenderer;
  readonly root: NsXmlElement;
  readonly frame: NsXmlFrame | null;
  readonly currentPage: NsXmlPage | null;
  readonly mounted: MountedXmlTree | null;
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
  readonly flushCount: number;
  getActiveNodeCount(): number;
  mount(entry: NsXmlAppEntry): NsXmlHostContext;
  flush(): number;
  getRect(nodeId: NodeId): Rect;
  setViewport(width: number, height: number): number;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
  setBackHandler(handler: (() => void) | null): void;
  triggerBack(): boolean;
  registerAfterFlush(hook: (drained: number) => void): () => void;
  registerViewportListener(hook: (width: number, height: number) => void): () => void;
  registerNodeValueListener(nodeId: NodeId | number, listener: NodeValueEventListener): () => void;
  registerAnimationEventListener(listener: AnimationEventListener): () => void;
  runLayoutBenchmark(nodeCount: number): NsLayoutBenchmarkResult;
  destroy(): void;
}

export interface CreateNsXmlHostContextOptions extends NsXmlRendererConfig {
  viewport?: { width: number; height: number } | undefined;
  androidRuntime?: AndroidRuntimeBridge | null | undefined;
  iosRuntime?: IosRuntimeBridge | null | undefined;
  nativeAddon?: NativeKernelAddon | null | undefined;
  kernel?: Kernel | undefined;
  /** Optional custom headless JS layout engine (DIP override; defaults to kernel headless layout). */
  layout?: LayoutEngine | null | undefined;
  useNativeUiBackend?: boolean | undefined;
  autoFlush?: boolean | undefined;
  onAfterFlush?: ((drained: number) => void) | undefined;
}

/**
 * Creates a self-contained `@ns-experiment/kernel` + MasonKit + XML host context.
 */
export function createNsXmlHostContext(
  options: CreateNsXmlHostContextOptions = {},
): NsXmlHostContext {
  const autoFlush = options.autoFlush ?? true;
  let context!: NsXmlHostContext;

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
    onViewportResize: () => context.flush(),
  });

  const { kernel, androidRuntime, iosRuntime, nativeAddon, isNativeNapiBackend, viewport } =
    hostRuntime;

  let mountedFrame: NsXmlFrame | null = null;
  let mountedTree: MountedXmlTree | null = null;
  let destroyed = false;
  let dirty = false;
  let flushScheduled = false;
  let mountedActive = false;

  let _lastFlushMs = 0;
  let _lastFlushed = 0;
  let _totalFlushed = 0;
  let _flushCount = 0;

  const scheduleAutoFlush = (): void => {
    dirty = true;
    if (!mountedActive || !autoFlush || flushScheduled || destroyed) return;
    flushScheduled = true;
    queueMicrotask(() => {
      flushScheduled = false;
      if (mountedActive && dirty && !destroyed) context.flush();
    });
  };

  const renderer = new NsXmlRenderer(kernel, {
    customTags: options.customTags,
    onMutate: () => {
      options.onMutate?.();
      scheduleAutoFlush();
    },
    onNodeClickableChange: (nodeId, clickable) => {
      androidRuntime?.setNodeClickable?.(nodeId, clickable);
      iosRuntime?.setNodeClickable?.(nodeId, clickable);
      options.onNodeClickableChange?.(nodeId, clickable);
    },
    onFrameElement: (el, defaultPage) => {
      if (!mountedFrame) {
        mountedFrame = new NsXmlFrame(renderer, {
          rootElement: el,
          host: context,
          autoFlush,
        });
        if (defaultPage) mountedFrame.navigate(defaultPage);
      }
    },
  });

  const root = renderer.createElement('view');
  hostRuntime.attachRoot(root.id);

  const cleanupMounted = (): void => {
    mountedActive = false;
    if (mountedFrame) {
      mountedFrame.destroy();
      mountedFrame = null;
    }
    if (mountedTree) {
      mountedTree.destroy();
      mountedTree = null;
    }
  };

  context = {
    kernel,
    renderer,
    root,
    get frame(): NsXmlFrame | null {
      return mountedFrame;
    },
    get currentPage(): NsXmlPage | null {
      return mountedFrame?.currentPage ?? null;
    },
    get mounted(): MountedXmlTree | null {
      return mountedTree;
    },
    androidRuntime,
    iosRuntime,
    nativeAddon,
    isNativeNapiBackend,
    viewport,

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

    getActiveNodeCount(): number {
      return renderer.getActiveNodeCount();
    },

    mount(entry: NsXmlAppEntry): NsXmlHostContext {
      if (destroyed) throw new Error('Cannot mount onto a destroyed NsXmlHostContext');
      cleanupMounted();

      if (typeof entry === 'string') {
        if (entry.trimStart().startsWith('<')) return context.mount({ xml: entry });
        const normalized = normalizeXmlModuleName(entry);
        const mod = resolveXmlModule(normalized);
        if (!mod) throw new Error(`XML module "${entry}" is not registered`);
        const assets = getCompiledModuleAssets(mod, normalized);
        if (assets.ast && assets.ast.tag.toLowerCase() === 'frame') {
          mountedTree = renderer.mountAst(assets.ast, {
            parentElement: root,
            stylesheet: assets.stylesheet,
            codeBehind: mod.codeBehind,
            moduleName: normalized,
          });
        } else {
          mountedFrame = new NsXmlFrame(renderer, { parentElement: root, host: context, autoFlush });
          mountedFrame.navigate(normalized);
        }
      } else if ('moduleName' in entry) {
        const normalized = normalizeXmlModuleName(entry.moduleName);
        const mod = resolveXmlModule(normalized);
        if (!mod) throw new Error(`XML module "${entry.moduleName}" is not registered`);
        const assets = getCompiledModuleAssets(mod, normalized);
        if (assets.ast && assets.ast.tag.toLowerCase() === 'frame') {
          mountedTree = renderer.mountAst(assets.ast, {
            parentElement: root,
            stylesheet: assets.stylesheet,
            codeBehind: mod.codeBehind,
            moduleName: normalized,
          });
        } else {
          mountedFrame = new NsXmlFrame(renderer, { parentElement: root, host: context, autoFlush });
          mountedFrame.navigate(entry);
        }
      } else {
        const ast = parseXml(entry.xml, '<entry>');
        const lowerTag = ast.tag.toLowerCase();
        if (lowerTag === 'page') {
          mountedFrame = new NsXmlFrame(renderer, { parentElement: root, host: context, autoFlush });
          mountedFrame.navigate({
            xml: entry.xml,
            css: entry.css,
            codeBehind: entry.codeBehind,
            bindingContext: entry.bindingContext,
          });
        } else {
          mountedTree = renderer.mountAst(ast, {
            parentElement: root,
            css: entry.css,
            codeBehind: entry.codeBehind,
            bindingContext: entry.bindingContext,
          });
        }
      }

      mountedActive = true;
      context.flush();
      return context;
    },

    flush(): number {
      if (destroyed) return 0;
      setRoot(kernel, root.id);
      let preDrained = 0;
      if (renderer.hasPendingHeadlessGridTemplates()) {
        preDrained += flush(kernel);
        renderer.applyPendingHeadlessGridTemplates();
      }
      computeLayout(kernel, root.id, viewport.width, viewport.height);
      const t0 = nowMs();
      const drained = preDrained + flush(kernel);
      _lastFlushMs = Math.max(0, nowMs() - t0);
      renderer.flushClickableChanges();
      _lastFlushed = drained;
      _totalFlushed += drained;
      _flushCount++;
      dirty = false;
      hostRuntime.notifyAfterFlush(drained);
      return drained;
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
      return renderer.dispatchNodeEvent(nodeId, eventName, event);
    },

    setBackHandler(handler: (() => void) | null): void {
      hostRuntime.setBackHandler(handler);
    },

    triggerBack(): boolean {
      return hostRuntime.triggerBack();
    },

    registerAfterFlush(hook: (drained: number) => void): () => void {
      return hostRuntime.registerAfterFlush(hook);
    },

    registerViewportListener(hook: (width: number, height: number) => void): () => void {
      return hostRuntime.registerViewportListener(hook);
    },

    registerNodeValueListener(
      nodeId: NodeId | number,
      listener: NodeValueEventListener,
    ): () => void {
      return hostRuntime.registerNodeValueListener(nodeId, listener);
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
      cleanupMounted();
      renderer.destroyElement(root);
      flush(kernel);
      hostRuntime.destroy();
    },
  };

  return context;
}

let lastBootstrappedContext: NsXmlHostContext | null = null;

/** Returns the most recently mounted `NsXmlHostContext`. */
export function getActiveNsXmlHostContext(): NsXmlHostContext | null {
  return lastBootstrappedContext;
}

export interface RunNativeScriptXmlAppOptions extends CreateNsXmlHostContextOptions {
  hostContext?: NsXmlHostContext | undefined;
  headless?: boolean | undefined;
}

/**
 * Idiomatic NativeScript XML entry point running on `@ns-experiment/kernel` + MasonKit
 * + `NsAndroidRuntime` (or headless Node/Vitest when `headless: true`).
 */
export function runNativeScriptXmlApp(
  entry: NsXmlAppEntry,
  options: RunNativeScriptXmlAppOptions = {},
): NsXmlHostContext | null {
  const androidRuntime =
    options.hostContext?.androidRuntime ?? resolveAndroidRuntime(options.androidRuntime);
  const iosRuntime = androidRuntime
    ? null
    : resolveIosRuntime(options.hostContext?.iosRuntime ?? options.iosRuntime);

  if (!androidRuntime && !iosRuntime && !options.headless && !options.hostContext) {
    return null;
  }

  if (options.backend !== undefined) {
    const resolvedBackendId = setDefaultLayoutBackend(options.backend, androidRuntime);
    if (iosRuntime && typeof iosRuntime.setDefaultBackend === 'function') {
      iosRuntime.setDefaultBackend(resolvedBackendId);
    }
  }

  const verifyTag = iosRuntime ? VERIFY_TAG_IOS : VERIFY_TAG;
  const activeRuntime = androidRuntime ?? iosRuntime;
  const registeredBackends = readRegisteredBackendNames(activeRuntime);
  if (androidRuntime && !options.hostContext) {
    const napiOk = androidRuntime.installNapiBindings();
    const defaultBackendId = androidRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    logVerify(
      `BOOT napi_installed=${napiOk} backends=[${registeredBackends.join(',')}] defaultBackend=${defaultBackendId}`,
      false,
      verifyTag,
    );
  } else if (iosRuntime && !options.hostContext) {
    const napiOk = iosRuntime.installNapiBindings();
    syncIosWireManifest(iosRuntime);
    const defaultBackendId = iosRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    logVerify(
      `BOOT napi_installed=${napiOk} backends=[${registeredBackends.join(',')}] defaultBackend=${defaultBackendId}`,
      false,
      verifyTag,
    );
  }

  const hostContext =
    options.hostContext ??
    createNsXmlHostContext({
      ...options,
      backend: undefined,
      androidRuntime,
      iosRuntime,
    });
  lastBootstrappedContext = hostContext;

  try {
    hostContext.mount(entry);

    if (activeRuntime) {
      const rootRect = hostContext.getRect(hostContext.root.id);
      const nodeCount = hostContext.getActiveNodeCount();
      const mountRenderOk = activeRuntime.verifyRenderedTree();
      const mountOk = rootRect.width > 0 && rootRect.height > 0 && nodeCount > 1 && mountRenderOk;

      const backendLabel = hostContext.isNativeNapiBackend
        ? registeredBackends.length > 0
          ? `napi-${registeredBackends.join('+')}`
          : 'napi-native'
        : 'js-fallback';
      logVerify(
        `${mountOk ? 'PASS' : 'FAIL'} xml_mount ` +
          `backend=${backendLabel} ` +
          `root=${Math.round(rootRect.width)}x${Math.round(rootRect.height)} ` +
          `nodes=${nodeCount} drained=${hostContext.totalFlushed} ` +
          `flushUs=${hostContext.lastFlushUs}`,
        !mountOk,
        verifyTag,
      );

      const beforeCount = hostContext.flushCount;
      hostContext.flush();
      const flushOk = hostContext.flushCount > beforeCount && hostContext.totalFlushed > 0;
      logVerify(
        `${flushOk ? 'PASS' : 'FAIL'} xml_reactive_flush ` +
          `flushCount=${hostContext.flushCount} totalDrained=${hostContext.totalFlushed} ` +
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

/** Ergonomic alias for `runNativeScriptXmlApp`. */
export const runXmlApp = runNativeScriptXmlApp;
