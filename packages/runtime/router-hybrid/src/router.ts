import {
  CommandFlag,
  CommandProducer,
  CommandRingBuffer,
  CommandRingReader,
  NODE_ID_NULL,
  Opcode,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  toNodeId,
  u32ToF32,
  type DecodedCommand,
  type NodeId,
  type Rect,
} from '@ns-experiment/kernel';
import { AotExecutionEngine } from '@ns-experiment/aot';
import type {
  ActiveRouteEntry,
  AotRouteDefinition,
  AotScreenContext,
  HybridRouterOptions,
  JsRuntimeHandle,
  JsRuntimeLoader,
  OtaOverrideManifest,
  OtaScreenContext,
  OtaScreenModule,
  ReleaseMode,
  RouteParams,
} from './types.js';

interface MountedScreen {
  readonly entry: ActiveRouteEntry;
  readonly cleanup: () => void;
}

interface BackStackItem {
  readonly route: string;
  readonly params: RouteParams;
}

/**
 * Hybrid Release Router supporting `'dynamic-napi'`, `'pure-aot'`, and `'hybrid-ota'` modes.
 *
 * All screens — whether AOT-compiled native screens or lazy-loaded JS/N-API OTA
 * route overrides — share ONE kernel tree and ONE `hostRootId` container with clean
 * unmount/mount handoffs and zero leaked `NodeId`s.
 */
export class HybridRouter {
  readonly mode: ReleaseMode;

  private readonly engine: AotExecutionEngine;
  private readonly hostRootId: NodeId;
  private readonly viewportWidth: number;
  private readonly viewportHeight: number;
  private readonly loadJsRuntimeFn: JsRuntimeLoader | null;

  private readonly aotRoutes = new Map<string, AotRouteDefinition>();
  private readonly otaOverrides = new Map<string, OtaOverrideManifest>();
  private readonly otaModuleCache = new Map<string, OtaScreenModule>();
  private readonly backStack: BackStackItem[] = [];

  private jsRuntime: JsRuntimeHandle | null = null;
  private jsRuntimeBootCount = 0;
  private sabRing: CommandRingBuffer | null = null;
  private nextOtaNodeId = 10_000;
  private active: MountedScreen | null = null;
  private destroyed = false;

  constructor(options: HybridRouterOptions) {
    this.mode = options.mode;
    this.viewportWidth = options.viewportWidth ?? 360;
    this.viewportHeight = options.viewportHeight ?? 640;
    this.loadJsRuntimeFn = options.loadJsRuntime ?? null;

    this.engine = new AotExecutionEngine({
      layout: options.layout,
      host: options.host,
      widgets: options.widgets,
    });

    // Allocate the single shared root host container in the unified C-kernel tree.
    this.hostRootId = this.engine.createNode(WidgetOpcode.VIEW, 0);
    this.engine.setStyleF32(this.hostRootId, StyleProp.WIDTH, this.viewportWidth, StyleUnit.POINTS);
    this.engine.setStyleF32(
      this.hostRootId,
      StyleProp.HEIGHT,
      this.viewportHeight,
      StyleUnit.POINTS,
    );
    this.engine.setRoot(this.hostRootId);
  }

  getHostRootId(): NodeId {
    return this.hostRootId;
  }

  getLiveNodeCount(): number {
    return this.engine.getNodeCount();
  }

  getBoundingClientRect(nodeId: NodeId): Rect {
    return this.engine.getBoundingClientRect(nodeId);
  }

  getChildren(nodeId: NodeId): readonly NodeId[] {
    return this.engine.getChildren(nodeId);
  }

  hasNode(nodeId: NodeId): boolean {
    return this.engine.hasNode(nodeId);
  }

  isJsRuntimeLoaded(): boolean {
    return this.jsRuntime !== null;
  }

  getJsRuntimeBootCount(): number {
    return this.jsRuntimeBootCount;
  }

  getCurrentRoute(): ActiveRouteEntry | null {
    return this.active?.entry ?? null;
  }

  getBackStack(): readonly BackStackItem[] {
    return this.backStack.slice();
  }

  /** Register an AOT-compiled native screen factory for `route`. */
  registerAotRoute(
    route: string,
    mount: AotRouteDefinition['mount'],
    unmount?: AotRouteDefinition['unmount'],
  ): void {
    this.aotRoutes.set(route, { route, mount, unmount });
  }

  unregisterAotRoute(route: string): void {
    this.aotRoutes.delete(route);
  }

  /** Register a JS/N-API OTA route override manifest (active in `'hybrid-ota'` and `'dynamic-napi'`). */
  registerOtaOverride(manifest: OtaOverrideManifest): void {
    this.otaOverrides.set(manifest.route, {
      ...manifest,
      enabled: manifest.enabled ?? true,
    });
    // Invalidate any previously cached module for this route when version/URL changes
    this.otaModuleCache.delete(manifest.route);
  }

  /** Remove an OTA override for `route`, restoring AOT native execution on next navigation. */
  removeOtaOverride(route: string): boolean {
    this.otaModuleCache.delete(route);
    return this.otaOverrides.delete(route);
  }

  hasActiveOtaOverride(route: string): boolean {
    if (this.mode === 'pure-aot') {
      return false;
    }
    const manifest = this.otaOverrides.get(route);
    return manifest !== undefined && manifest.enabled !== false;
  }

  /**
   * Navigate to `route` with optional `params`, pushing the previous route onto the back stack.
   * Lazily boots the JS/N-API runtime ONLY if the target route executes via OTA/dynamic mode.
   */
  async navigate(route: string, params: RouteParams = {}): Promise<ActiveRouteEntry> {
    this.assertNotDestroyed();
    if (this.active) {
      this.backStack.push({
        route: this.active.entry.route,
        params: this.active.entry.params,
      });
    }
    return this.mountRoute(route, params);
  }

  /** Pop the previous route from the back stack and transition cleanly back to it. */
  async goBack(): Promise<ActiveRouteEntry | null> {
    this.assertNotDestroyed();
    const prev = this.backStack.pop();
    if (!prev) {
      return null;
    }
    return this.mountRoute(prev.route, prev.params);
  }

  /** Unmount the active screen and release the shared kernel + lazy JS runtime. */
  async destroy(): Promise<void> {
    if (this.destroyed) {
      return;
    }
    this.unmountActiveScreen();
    this.backStack.length = 0;
    this.otaModuleCache.clear();
    this.engine.destroy();
    if (this.jsRuntime?.dispose) {
      await this.jsRuntime.dispose();
    }
    this.jsRuntime = null;
    this.sabRing = null;
    this.destroyed = true;
  }

  private assertNotDestroyed(): void {
    if (this.destroyed) {
      throw new Error('HybridRouter has been destroyed');
    }
  }

  private unmountActiveScreen(): void {
    if (!this.active) {
      return;
    }
    const current = this.active;
    this.active = null;
    current.cleanup();
    const rootId = current.entry.screenRootId;
    if (rootId !== NODE_ID_NULL && this.engine.hasNode(rootId)) {
      this.engine.removeChild(this.hostRootId, rootId);
      this.engine.destroyNode(rootId);
    }
  }

  private async ensureJsRuntime(): Promise<JsRuntimeHandle> {
    if (this.jsRuntime) {
      return this.jsRuntime;
    }
    if (!this.loadJsRuntimeFn) {
      throw new Error(
        `HybridRouter (${this.mode}) requires loadJsRuntime to execute JS/N-API routes`,
      );
    }
    this.jsRuntimeBootCount++;
    this.jsRuntime = await this.loadJsRuntimeFn();
    if (!this.sabRing) {
      this.sabRing = CommandRingBuffer.create();
    }
    return this.jsRuntime;
  }

  private async mountRoute(route: string, params: RouteParams): Promise<ActiveRouteEntry> {
    const shouldUseOta =
      this.mode === 'dynamic-napi' ||
      (this.mode === 'hybrid-ota' && this.hasActiveOtaOverride(route));

    if (shouldUseOta) {
      return this.mountOtaRoute(route, params);
    }
    return this.mountAotRoute(route, params);
  }

  private mountAotRoute(route: string, params: RouteParams): ActiveRouteEntry {
    const def = this.aotRoutes.get(route);
    if (!def) {
      throw new Error(`No AOT route registered for "${route}" in ${this.mode} mode`);
    }

    this.unmountActiveScreen();

    const ctx: AotScreenContext = {
      route,
      params,
      hostRootId: this.hostRootId,
      sink: this.engine,
      getBoundingClientRect: (id) => this.engine.getBoundingClientRect(id),
    };

    const screenRootId = def.mount(ctx);
    if (screenRootId !== NODE_ID_NULL) {
      this.engine.appendChild(this.hostRootId, screenRootId);
    }
    this.engine.computeLayout(this.hostRootId, this.viewportWidth, this.viewportHeight);

    const entry: ActiveRouteEntry = {
      route,
      params,
      kind: 'aot',
      screenRootId,
    };

    this.active = {
      entry,
      cleanup: () => {
        def.unmount?.(screenRootId, ctx);
      },
    };
    return entry;
  }

  private async mountOtaRoute(route: string, params: RouteParams): Promise<ActiveRouteEntry> {
    const manifest: OtaOverrideManifest =
      this.otaOverrides.get(route) ?? {
        route,
        version: 'dynamic-0.0.0',
        bundleUrl: `app://${route}`,
        enabled: true,
      };

    const runtime = await this.ensureJsRuntime();
    let mod = this.otaModuleCache.get(route);
    if (!mod || mod.version !== manifest.version) {
      mod = await runtime.loadOtaModule(route, manifest);
      this.otaModuleCache.set(route, mod);
    }

    // Unmount previous screen (AOT or OTA) cleanly BEFORE mounting the new screen.
    this.unmountActiveScreen();

    const ring = this.sabRing ?? CommandRingBuffer.create();
    this.sabRing = ring;

    const producer = new CommandProducer(ring, {
      initialNodeId: this.nextOtaNodeId,
    });

    const flushIntoSharedEngine = (): number => {
      const drained = this.drainRingIntoEngine(ring);
      return drained;
    };

    const ctx: OtaScreenContext = {
      route,
      params,
      hostRootId: this.hostRootId,
      producer,
      manifest,
      flush: flushIntoSharedEngine,
      getBoundingClientRect: (id) => this.engine.getBoundingClientRect(id),
    };

    const screenRootId = mod.mount(ctx);
    // Flush any pending SAB mutations encoded by the OTA module into the shared kernel tree.
    flushIntoSharedEngine();

    // Advance OTA node counter past any allocated IDs so future OTA screens never collide.
    const nextCandidate = (screenRootId as number) + 1000;
    if (nextCandidate > this.nextOtaNodeId) {
      this.nextOtaNodeId = nextCandidate;
    }

    if (screenRootId !== NODE_ID_NULL && this.engine.hasNode(screenRootId)) {
      const parent = this.engine.getParent(screenRootId);
      if (parent !== this.hostRootId) {
        this.engine.appendChild(this.hostRootId, screenRootId);
      }
    }
    this.engine.computeLayout(this.hostRootId, this.viewportWidth, this.viewportHeight);

    const entry: ActiveRouteEntry = {
      route,
      params,
      kind: 'ota-napi',
      screenRootId,
      otaVersion: mod.version,
    };

    const activeModule = mod;
    this.active = {
      entry,
      cleanup: () => {
        activeModule.unmount?.(screenRootId, ctx);
        flushIntoSharedEngine();
      },
    };
    return entry;
  }

  /** Drains SAB commands from an OTA JS producer directly into the shared `AotExecutionEngine`. */
  private drainRingIntoEngine(ring: CommandRingBuffer): number {
    const reader = CommandRingReader.attach(ring);
    return reader.drain((cmd: DecodedCommand) => {
      this.applyDecodedCommand(cmd);
    });
  }

  private applyDecodedCommand(cmd: DecodedCommand): void {
    switch (cmd.opcode) {
      case Opcode.NOOP:
        return;
      case Opcode.CREATE_NODE:
        this.engine.createNodeWithId(cmd.nodeId, cmd.arg0 & 0xff, cmd.arg1 >>> 0);
        return;
      case Opcode.DESTROY_NODE:
        this.engine.destroyNode(cmd.nodeId);
        return;
      case Opcode.APPEND_CHILD:
        this.engine.appendChild(cmd.nodeId, toNodeId(cmd.arg0));
        return;
      case Opcode.INSERT_BEFORE:
        this.engine.insertBefore(cmd.nodeId, toNodeId(cmd.arg0), toNodeId(cmd.arg1));
        return;
      case Opcode.REMOVE_CHILD:
        this.engine.removeChild(cmd.nodeId, toNodeId(cmd.arg0));
        return;
      case Opcode.SET_ROOT:
        this.engine.setRoot(cmd.nodeId);
        return;
      case Opcode.MARK_DIRTY:
        this.engine.markDirty(cmd.nodeId);
        return;
      case Opcode.COMPUTE_LAYOUT:
        this.engine.computeLayout(cmd.nodeId, u32ToF32(cmd.arg0), u32ToF32(cmd.arg1));
        return;
      case Opcode.LAYOUT_SET_F32:
        this.engine.setStyleF32(cmd.nodeId, cmd.propId, u32ToF32(cmd.arg0), cmd.arg1 as StyleUnit);
        return;
      case Opcode.LAYOUT_SET_I32:
        this.engine.setStyleI32(cmd.nodeId, cmd.propId, cmd.arg0 | 0);
        return;
      case Opcode.LAYOUT_SET_EDGES_F32:
        this.engine.setStyleEdgesF32(cmd.nodeId, cmd.propId, u32ToF32(cmd.arg0), cmd.arg1 >>> 0);
        return;
      case Opcode.LAYOUT_RESET_STYLE:
        this.engine.resetStyle(cmd.nodeId);
        return;
      case Opcode.HOST_SET_BG_COLOR:
        this.engine.setHostBgColor(cmd.nodeId, cmd.arg0);
        return;
      case Opcode.HOST_SET_OPACITY:
        this.engine.setHostOpacity(cmd.nodeId, u32ToF32(cmd.arg0));
        return;
      case Opcode.HOST_SET_VISIBILITY:
        this.engine.setHostVisibility(cmd.nodeId, cmd.arg0);
        return;
      case Opcode.HOST_SET_CLIP:
        this.engine.setHostClip(cmd.nodeId, cmd.arg0 !== 0);
        return;
      default:
        if (cmd.opcode >= 0xa0) {
          if ((cmd.flags & CommandFlag.SLAB_PAYLOAD) !== 0 && cmd.slabBytes) {
            this.engine.setWidgetBytesProp(cmd.nodeId, cmd.opcode, cmd.propId, cmd.slabBytes);
          } else {
            this.engine.setWidgetProp(cmd.nodeId, cmd.opcode, cmd.propId, cmd.arg0, cmd.arg1);
          }
        }
        return;
    }
  }
}

export function createHybridRouter(options: HybridRouterOptions): HybridRouter {
  return new HybridRouter(options);
}
