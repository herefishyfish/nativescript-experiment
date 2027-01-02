import type {
  CommandProducer,
  CommandSink,
  HostAdapter,
  LayoutEngine,
  NodeId,
  Rect,
  WidgetHandler,
} from '@ns-experiment/kernel';

/** Supported release execution modes for `@ns-experiment/router-hybrid`. */
export type ReleaseMode = 'dynamic-napi' | 'pure-aot' | 'hybrid-ota';

/** Execution path actually used to render a route. */
export type RouteExecutionKind = 'aot' | 'ota-napi';

export type RouteParams = Readonly<Record<string, string | number | boolean>>;

/** Manifest describing a remote/over-the-air JS+N-API override for a route. */
export interface OtaOverrideManifest {
  readonly route: string;
  readonly version: string;
  readonly bundleUrl: string;
  readonly sha256?: string | undefined;
  readonly enabled?: boolean | undefined;
}

/** Context passed to AOT-compiled native screen factories (direct zero-SAB sink). */
export interface AotScreenContext {
  readonly route: string;
  readonly params: RouteParams;
  readonly hostRootId: NodeId;
  readonly sink: CommandSink<NodeId>;
  readonly getBoundingClientRect: (nodeId: NodeId) => Rect;
}

export interface AotRouteDefinition {
  readonly route: string;
  readonly mount: (ctx: AotScreenContext) => NodeId;
  readonly unmount?: ((screenRootId: NodeId, ctx: AotScreenContext) => void) | undefined;
}

/** Context passed to lazy-loaded JS/N-API OTA screen modules (SAB command producer). */
export interface OtaScreenContext {
  readonly route: string;
  readonly params: RouteParams;
  readonly hostRootId: NodeId;
  readonly producer: CommandProducer;
  readonly manifest: OtaOverrideManifest;
  readonly flush: () => number;
  readonly getBoundingClientRect: (nodeId: NodeId) => Rect;
}

export interface OtaScreenModule {
  readonly version: string;
  readonly mount: (ctx: OtaScreenContext) => NodeId;
  readonly unmount?: ((screenRootId: NodeId, ctx: OtaScreenContext) => void) | undefined;
}

/** Handle representing a lazily booted JS/N-API runtime instance. */
export interface JsRuntimeHandle {
  readonly runtimeId: string;
  readonly loadOtaModule: (
    route: string,
    manifest: OtaOverrideManifest,
  ) => Promise<OtaScreenModule> | OtaScreenModule;
  readonly dispose?: (() => Promise<void> | void) | undefined;
}

export type JsRuntimeLoader = () => Promise<JsRuntimeHandle> | JsRuntimeHandle;

export interface ActiveRouteEntry {
  readonly route: string;
  readonly params: RouteParams;
  readonly kind: RouteExecutionKind;
  readonly screenRootId: NodeId;
  readonly otaVersion?: string | undefined;
}

export interface HybridRouterOptions {
  readonly mode: ReleaseMode;
  readonly viewportWidth?: number | undefined;
  readonly viewportHeight?: number | undefined;
  readonly layout?: LayoutEngine | null | undefined;
  readonly host?: HostAdapter | null | undefined;
  readonly widgets?:
    | ReadonlyMap<number, WidgetHandler>
    | Record<number, WidgetHandler>
    | undefined;
  /**
   * Lazily invoked ONLY when navigating to a route requiring JS/N-API execution
   * (never called when navigating purely between AOT screens!).
   */
  readonly loadJsRuntime?: JsRuntimeLoader | undefined;
}
