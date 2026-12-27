import { ensureNativeAngularGlobals } from './ensure-runtime.js';
import {
  APP_ID, ApplicationRef, DOCUMENT, ErrorHandler, NgModuleRef, PLATFORM_ID,
  RendererFactory2, Sanitizer, ɵINJECTOR_SCOPE, ɵinternalCreateApplication,
  type ApplicationConfig, type Type,
} from '@angular/core';
import {
  createKernelHostRuntime, logVerify, readRegisteredBackendNames,
  resolveAndroidRuntime, resolveIosRuntime, syncIosWireManifest,
  type AndroidRuntimeBridge, type IosRuntimeBridge,
} from '@ns-experiment/host';
import {
  flush, getDefaultLayoutBackendId, setDefaultLayoutBackend,
  type Kernel, type LayoutBackendSpec, type LayoutEngine, type NativeKernelAddon, type NodeId,
} from '@ns-experiment/kernel';
import { NS_HOST_CONTEXT, type NsHostContext } from './context.js';
import { NsAngularRendererFactory, NsNativeSanitizer, type NsAngularRendererOptions } from './renderer.js';
import { createZeroDomDocumentStub, emitAndroidMountVerification } from './bootstrap.js';

export {
  bootstrapNsAngular, type BootstrapNsAngularOptions, type NsAngularApplication,
} from './bootstrap.js';

export const VERIFY_TAG = 'NS_EXPERIMENT_ANGULAR_ANDROID';
export const VERIFY_TAG_IOS = 'NS_EXPERIMENT_ANGULAR_IOS';

export interface CreateNsHostContextOptions extends NsAngularRendererOptions {
  viewport?: { width: number; height: number } | undefined;
  androidRuntime?: AndroidRuntimeBridge | null | undefined;
  iosRuntime?: IosRuntimeBridge | null | undefined;
  nativeAddon?: NativeKernelAddon | null | undefined;
  kernel?: Kernel | undefined;
  layout?: LayoutEngine | null | undefined;
  useNativeUiBackend?: boolean | undefined;
}

/** Creates a self-contained kernel + MasonKit + `NsAngularRendererFactory` host context. */
export function createNsHostContext(options: CreateNsHostContextOptions = {}): NsHostContext {
  ensureNativeAngularGlobals();
  let context!: NsHostContext;
  let destroyed = false;

  const hostRuntime = createKernelHostRuntime({
    backend: options.backend, viewport: options.viewport,
    androidRuntime: options.androidRuntime, iosRuntime: options.iosRuntime,
    nativeAddon: options.nativeAddon,
    kernel: options.kernel, layout: options.layout,
    useNativeUiBackend: options.useNativeUiBackend, onAfterFlush: options.onAfterFlush,
    onNodeEvent: (nodeId, eventName, event) => context.dispatchNodeEvent(nodeId, eventName, event),
    onAfterNodeValueDispatch: () => { context.appRef?.tick(); },
    onViewportResize: (w, h) => {
      factory.setViewport(root.id, w, h);
      const beforeEnd = factory.endCount;
      context.appRef?.tick();
      return factory.endCount === beforeEnd ? factory.end() : factory.lastFlushed;
    },
    onAfterBack: () => { context.appRef?.tick(); },
  });

  const factory = new NsAngularRendererFactory(hostRuntime.kernel, {
    customTags: options.customTags,
    onNodeClickableChange: (nodeId, clickable) => {
      hostRuntime.androidRuntime?.setNodeClickable?.(nodeId, clickable);
      hostRuntime.iosRuntime?.setNodeClickable?.(nodeId, clickable);
      options.onNodeClickableChange?.(nodeId, clickable);
    },
    onAfterFlush: (drained) => hostRuntime.notifyAfterFlush(drained),
  });

  const renderer = factory.createRenderer(null, null);
  const root = renderer.createElement('view');
  renderer.setRootHostNode(root);
  hostRuntime.attachRoot(root.id);
  factory.setViewport(root.id, hostRuntime.viewport.width, hostRuntime.viewport.height);

  context = {
    kernel: hostRuntime.kernel, factory, renderer, root,
    androidRuntime: hostRuntime.androidRuntime,
    iosRuntime: hostRuntime.iosRuntime,
    nativeAddon: hostRuntime.nativeAddon,
    isNativeNapiBackend: hostRuntime.isNativeNapiBackend,
    viewport: hostRuntime.viewport,
    get lastFlushMs(): number { return factory.lastFlushMs; },
    get lastFlushUs(): number { return factory.lastFlushUs; },
    appRef: null,
    getRect: (nodeId) => hostRuntime.getRect(nodeId),
    setViewport: (width, height) => hostRuntime.setViewport(width, height),
    flush: () => (destroyed ? 0 : factory.end()),
    dispatchNodeEvent(nodeId: NodeId, eventName: string, event: unknown = { nodeId, eventName }): boolean {
      if (destroyed) return false;
      const handled = renderer.dispatchNodeEvent(nodeId, eventName, event);
      if (handled && context.appRef) context.appRef.tick();
      return handled;
    },
    dispatchNodeValueEvent: (id, ev, raw) => hostRuntime.dispatchNodeValueEvent(id, ev, raw),
    registerNodeValueListener: (id, fn) => hostRuntime.registerNodeValueListener(id, fn),
    registerAnimationEventListener: (fn) => hostRuntime.registerAnimationEventListener(fn),
    setBackHandler: (handler) => hostRuntime.setBackHandler(handler),
    triggerBack: () => hostRuntime.triggerBack(),
    getFragmentHostSupport: () => hostRuntime.getFragmentHostSupport(),
    layoutSubtreeRoot: (nodeId, widthDp, heightDp) =>
      hostRuntime.layoutSubtreeRoot(nodeId, widthDp, heightDp),
    registerAfterFlush: (hook) => hostRuntime.registerAfterFlush(hook),
    registerViewportListener: (hook) => hostRuntime.registerViewportListener(hook),
    runLayoutBenchmark: (nodeCount) => hostRuntime.runLayoutBenchmark(nodeCount),
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      context.appRef?.destroy();
      context.appRef = null;
      renderer.destroyNode(root);
      flush(hostRuntime.kernel);
      hostRuntime.destroy();
    },
  };

  return context;
}

let pendingHostContext: NsHostContext | null = null;
let lastBootstrappedContext: NsHostContext | null = null;

/** Returns the most recently bootstrapped `NsHostContext`. */
export function getActiveNsHostContext(): NsHostContext | null {
  return lastBootstrappedContext;
}

export interface NativeScriptApplicationConfig extends ApplicationConfig {
  hostContext?: NsHostContext | undefined;
}

/** Bootstraps a real standalone Angular root component onto `@ns-experiment/kernel`. */
export async function bootstrapApplication<T>(
  rootComponent: Type<T>,
  config?: NativeScriptApplicationConfig,
): Promise<ApplicationRef> {
  ensureNativeAngularGlobals();
  const hostContext = config?.hostContext ?? pendingHostContext ?? createNsHostContext();
  if (pendingHostContext === hostContext) pendingHostContext = null;
  lastBootstrappedContext = hostContext;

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
      ...(config?.providers ?? []),
    ],
  });

  hostContext.appRef = appRef;
  await appRef.whenStable();
  appRef.tick();
  if (hostContext.factory.endCount === 0) hostContext.factory.end();
  return appRef;
}

export interface RunNativeScriptAngularAppOptions {
  appModuleBootstrap: () => Promise<ApplicationRef | NgModuleRef<unknown>>;
  backend?: LayoutBackendSpec | undefined;
  androidRuntime?: AndroidRuntimeBridge | null | undefined;
  iosRuntime?: IosRuntimeBridge | null | undefined;
  nativeAddon?: NativeKernelAddon | null | undefined;
  viewport?: { width: number; height: number } | undefined;
  headless?: boolean | undefined;
}

/** Idiomatic NativeScript Angular entry point hiding kernel/MasonKit/native plumbing. */
export function runNativeScriptAngularApp(
  options: RunNativeScriptAngularAppOptions,
): Promise<ApplicationRef | NgModuleRef<unknown> | void> {
  ensureNativeAngularGlobals();
  const androidRuntime = resolveAndroidRuntime(options.androidRuntime);
  const iosRuntime = androidRuntime ? null : resolveIosRuntime(options.iosRuntime);
  if (!androidRuntime && !iosRuntime && !options.headless) return Promise.resolve();
  if (options.backend !== undefined) {
    const resolvedBackendId = setDefaultLayoutBackend(options.backend, androidRuntime);
    if (iosRuntime && typeof iosRuntime.setDefaultBackend === 'function') {
      iosRuntime.setDefaultBackend(resolvedBackendId);
    }
  }

  const verifyTag = iosRuntime ? VERIFY_TAG_IOS : VERIFY_TAG;
  const activeRuntime = androidRuntime ?? iosRuntime;
  const registeredBackends = readRegisteredBackendNames(activeRuntime);
  if (androidRuntime) {
    const napiOk = androidRuntime.installNapiBindings();
    const defaultBackendId = androidRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    logVerify(verifyTag, `BOOT napi_installed=${napiOk} backends=[${registeredBackends.join(',')}] defaultBackend=${defaultBackendId}`);
  } else if (iosRuntime) {
    const napiOk = iosRuntime.installNapiBindings();
    syncIosWireManifest(iosRuntime);
    const defaultBackendId = iosRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    logVerify(verifyTag, `BOOT napi_installed=${napiOk} backends=[${registeredBackends.join(',')}] defaultBackend=${defaultBackendId}`);
  }

  const hostContext = createNsHostContext({
    androidRuntime, iosRuntime, nativeAddon: options.nativeAddon, viewport: options.viewport,
  });
  pendingHostContext = hostContext;

  return Promise.resolve()
    .then(() => options.appModuleBootstrap())
    .then((result) => {
      const appRef = result instanceof ApplicationRef ? result : hostContext.appRef;
      if (appRef) { hostContext.appRef = appRef; appRef.tick(); }
      if (activeRuntime) emitAndroidMountVerification(verifyTag, activeRuntime, hostContext, registeredBackends);
      return result;
    })
    .catch((err) => {
      logVerify(verifyTag, `FAIL bootstrap_error ${err instanceof Error ? err.stack ?? err.message : String(err)}`, true);
      throw err;
    });
}
