import { ensureNativeAngularGlobals } from './ensure-runtime.js';
import {
  DOCUMENT,
  ErrorHandler,
  RendererFactory2,
  Sanitizer,
  createComponent,
  createEnvironmentInjector,
  type ComponentRef,
  type EnvironmentInjector,
  type EnvironmentProviders,
  type Provider,
  type Type,
} from '@angular/core';
import {
  logVerify,
  verifyNativeNapiFlush,
  type AndroidRuntimeBridge,
  type IosRuntimeBridge,
} from '@ns-experiment/host';
import {
  DisplayMode,
  FlexDirection,
  StyleProp,
  StyleUnit,
  flush,
  setRoot,
  setStyleF32,
  setStyleI32,
  type Kernel,
  type NodeId,
} from '@ns-experiment/kernel';
import type { NsHostContext } from './context.js';
import {
  NsAngularRenderer,
  NsAngularRendererFactory,
  NsNativeSanitizer,
  type NsAngularNode,
  type NsAngularRendererOptions,
} from './renderer.js';

export function createZeroDomDocumentStub(root: NsAngularNode): Record<string, unknown> {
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

export function emitAndroidMountVerification(
  tag: string,
  nativeRuntime: Pick<AndroidRuntimeBridge | IosRuntimeBridge, 'verifyRenderedTree' | 'emitVerificationLog'>,
  hostContext: NsHostContext,
  registeredBackends: readonly string[],
): void {
  const rootRect = hostContext.getRect(hostContext.root.id);
  const nodeCount = hostContext.renderer.getActiveNodeCount();
  const mountRenderOk = nativeRuntime.verifyRenderedTree();
  const mountOk = rootRect.width > 0 && rootRect.height > 0 && nodeCount > 1 && mountRenderOk;

  const backendLabel = hostContext.isNativeNapiBackend
    ? registeredBackends.length > 0
      ? `napi-${registeredBackends.join('+')}`
      : 'napi-native'
    : 'js-fallback';
  logVerify(
    tag,
    `${mountOk ? 'PASS' : 'FAIL'} angular_mount ` +
      `backend=${backendLabel} root=${Math.round(rootRect.width)}x${Math.round(rootRect.height)} ` +
      `nodes=${nodeCount} drained=${hostContext.factory.totalFlushed} flushUs=${hostContext.lastFlushUs}`,
    !mountOk,
  );

  const beforeCount = hostContext.factory.endCount;
  hostContext.factory.end();
  const signalOk = hostContext.factory.endCount > beforeCount && hostContext.factory.totalFlushed > 0;
  logVerify(
    tag,
    `${signalOk ? 'PASS' : 'FAIL'} angular_signal_update ` +
      `endCount=${hostContext.factory.endCount} totalDrained=${hostContext.factory.totalFlushed} ` +
      `flushUs=${hostContext.lastFlushUs}`,
    !signalOk,
  );

  const napiAvailable = hostContext.nativeAddon !== null;
  const napiFlushOk = verifyNativeNapiFlush(hostContext.nativeAddon);
  const nativeRenderVerified = nativeRuntime.verifyRenderedTree();
  nativeRuntime.emitVerificationLog(tag);
  const nativeTreeOk = nativeRenderVerified && napiFlushOk;

  logVerify(
    tag,
    `${nativeTreeOk ? 'PASS' : 'FAIL'} native_render_tree ` +
      `nodes=${nodeCount} backends=[${registeredBackends.join(',')}] ` +
      `napi=${napiAvailable} napi_ui=${hostContext.isNativeNapiBackend} napi_flush=${napiFlushOk}`,
    !nativeTreeOk,
  );

  const passed = mountOk && signalOk && nativeTreeOk;
  logVerify(tag, `${passed ? 'PASS' : 'FAIL'} ALL_CHECKS_COMPLETE`, !passed);
}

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
    return factory.endCount === before ? factory.end() : factory.lastFlushed;
  };
  tick();

  return {
    componentRef,
    instance: componentRef.instance,
    root,
    factory,
    renderer,
    injector,
    tick,
    setViewport(width: number, height: number): number {
      if (destroyed) return 0;
      factory.setViewport(root.id, width, height);
      setStyleF32(kernel, root.id, StyleProp.WIDTH, width, StyleUnit.POINTS);
      setStyleF32(kernel, root.id, StyleProp.HEIGHT, height, StyleUnit.POINTS);
      return tick();
    },
    dispatchNodeEvent(nodeId: NodeId, eventName: string, event: unknown = { nodeId, eventName }): boolean {
      if (destroyed) return false;
      const handled = renderer.dispatchNodeEvent(nodeId, eventName, event);
      if (handled) tick();
      return handled;
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      componentRef.destroy();
      injector.destroy();
      renderer.destroyNode(root);
      flush(kernel);
    },
  };
}
