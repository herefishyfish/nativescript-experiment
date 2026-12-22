/**
 * Zero-Mason iOS Standard SharedArrayBuffer (SAB) command bridge (`BACKEND_STANDARD = 1`).
 *
 * Reuses the exact `StandardSabSession`, `StandardSabRing`, and `NapiStandardSabTransport`
 * binary ring encoder from `./sab-android.ts` (Dependency Inversion — zero duplicated ring
 * encoding) and adapts Swift/Objective-C `NsIosRuntime.shared` onto `StandardSabNativeViewProvider`
 * and `CompatNativeViewBridge`.
 */

import { getActiveWireRegistry, syncWireRegistry } from '@ns-experiment/kernel';
import { installNativeViewBridge, type ViewBase } from './view.js';
import type { CompatNativeViewBridge } from './kernel-host.js';
import {
  BACKEND_STANDARD,
  NapiStandardSabTransport,
  StandardSabSession,
  getActiveStandardSabSession,
  getNativeStandardKernelAddon,
  installStandardSabSession,
  type StandardSabFlushTransport,
  type StandardSabNativeViewProvider,
  type StandardSabRingLike,
} from './sab-android.js';

/** Structural surface of Swift/ObjC `@objc` `NsIosRuntime.shared`. */
export interface IosStandardRuntimeBridge {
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
  hasBackend?(backendId: number): boolean;
  isLayoutValid?(nodeId: number): boolean;
  requestNodeLayout?(nodeId: number): void;
  setLegacyRootView?(nativeView: unknown): void;
}

/** iOS `CompatNativeViewBridge` exposing hosted `UIView` handle registration and release. */
export interface IosNativeViewBridge extends CompatNativeViewBridge {
  readonly platform: 'ios';
  releaseNativeView(handle: number): void;
}

export interface CreateIosStandardSabSessionOptions {
  transport?: StandardSabFlushTransport | undefined;
  ring?: StandardSabRingLike | undefined;
  capacity?: number | undefined;
  slabCapacity?: number | undefined;
  backendId?: number | undefined;
  /** Whether to install the created session as the active iOS session. Defaults to `true`. */
  install?: boolean | undefined;
}

export interface MountIosStandardRootOptions {
  viewController?: unknown;
}

interface IosGlobalBindings {
  NsIosRuntime?: {
    shared?: IosStandardRuntimeBridge | (() => IosStandardRuntimeBridge | null | undefined);
  };
  NsIosUiEventListener?: new (impl: {
    onNodeEvent(nodeId: number, eventName: string): void;
    onNodeValueEvent(nodeId: number, eventName: string, value: string): void;
  }) => unknown;
}

const iosSessions = new WeakSet<StandardSabSession>();
const sessionRuntimeMap = new WeakMap<StandardSabSession, IosStandardRuntimeBridge>();
let activeIosStandardSabSession: StandardSabSession | null = null;

/** Resolve `globalThis.NsIosRuntime.shared` (supports both property getter and method bridging). */
export function getIosStandardRuntime(): IosStandardRuntimeBridge | null {
  const g = globalThis as unknown as IosGlobalBindings;
  const raw = g.NsIosRuntime?.shared;
  if (typeof raw === 'function') {
    const resolved = raw();
    return resolved ?? null;
  }
  return raw ?? null;
}

/** Create an iOS `CompatNativeViewBridge` backed by `NsIosRuntime.shared`'s `UIView` handle table. */
export function createIosNativeViewBridge(
  runtime: IosStandardRuntimeBridge,
  viewController?: unknown,
): IosNativeViewBridge {
  return {
    platform: 'ios',
    get context() {
      return viewController ?? runtime;
    },
    registerNativeView(nativeView: unknown): number {
      return runtime.registerHostedView(nativeView);
    },
    releaseNativeView(handle: number): void {
      if (handle !== 0) {
        runtime.releaseHostedView(handle);
      }
    },
  };
}

/** Check whether a `StandardSabSession` belongs to the iOS bridge. */
export function isIosSabSession(session: StandardSabSession | null): boolean {
  return session !== null && iosSessions.has(session);
}

/** Return the currently active iOS Standard SAB session, or `null` when inactive. */
export function getActiveIosStandardSabSession(): StandardSabSession | null {
  return activeIosStandardSabSession;
}

/** Return `true` when an iOS Standard SAB session is actively installed. */
export function isIosStandardSabActive(): boolean {
  return activeIosStandardSabSession !== null;
}

/**
 * Install (or clear with `null`) the active iOS Standard SAB session.
 * Mirrors into `installStandardSabSession()` so shared `view.ts` / `pickers.ts` / `widgets.ts`
 * code paths operate identically with zero duplicated ring logic.
 */
export function installIosStandardSabSession(session: StandardSabSession | null): void {
  const prev = activeIosStandardSabSession;
  activeIosStandardSabSession = session;
  if (session !== null) {
    iosSessions.add(session);
    installStandardSabSession(session);
  } else if (prev !== null && getActiveStandardSabSession() === prev) {
    installStandardSabSession(null);
  }
}

/** Sync the dynamic wire registry from `runtime.wireManifestJson()` when non-empty. */
export function syncIosWireRegistry(runtime: IosStandardRuntimeBridge): boolean {
  if (typeof runtime.wireManifestJson !== 'function') {
    return false;
  }
  const json = runtime.wireManifestJson();
  if (typeof json !== 'string') {
    return false;
  }
  const trimmed = json.trim();
  if (trimmed === '' || trimmed === '{}') {
    return false;
  }
  syncWireRegistry(trimmed);
  return true;
}

function wrapIosRuntimeAsProvider(runtime: IosStandardRuntimeBridge): StandardSabNativeViewProvider {
  const provider: StandardSabNativeViewProvider = {
    getNativeView(nodeId: number): unknown {
      return runtime.getNativeView(nodeId);
    },
    registerHostedView(nativeView: unknown): number {
      return runtime.registerHostedView(nativeView);
    },
    setUiEventListener(listener: unknown): void {
      const g = globalThis as unknown as IosGlobalBindings;
      const ListenerCtor = g.NsIosUiEventListener;
      if (
        listener !== null &&
        typeof listener === 'object' &&
        typeof ListenerCtor === 'function' &&
        'onNodeEvent' in listener &&
        'onNodeValueEvent' in listener
      ) {
        runtime.setUiEventListener(
          new ListenerCtor(
            listener as {
              onNodeEvent(nodeId: number, eventName: string): void;
              onNodeValueEvent(nodeId: number, eventName: string, value: string): void;
            },
          ),
        );
        return;
      }
      runtime.setUiEventListener(listener);
    },
    getRegisteredBackendNames(): readonly string[] {
      return Array.from(runtime.getRegisteredBackendNames());
    },
    installNapiBindings(): boolean {
      return runtime.installNapiBindings();
    },
  };
  if (typeof runtime.hasBackend === 'function') {
    provider.hasBackend = (backendId: number) => runtime.hasBackend!(backendId);
  }
  if (typeof runtime.isLayoutValid === 'function') {
    provider.isLayoutValid = (nodeId: number) => runtime.isLayoutValid!(nodeId);
  }
  if (typeof runtime.requestNodeLayout === 'function') {
    provider.requestNodeLayout = (nodeId: number) => runtime.requestNodeLayout!(nodeId);
  }
  return provider;
}

function wireHostedHandleRelease(
  session: StandardSabSession,
  runtime: IosStandardRuntimeBridge,
): void {
  const activeHandleByNode = new Map<number, number>();
  const retiredHandles: number[] = [];

  const drainRetiredHandles = (): void => {
    if (retiredHandles.length === 0) {
      return;
    }
    const toRelease = retiredHandles.splice(0, retiredHandles.length);
    for (let i = 0; i < toRelease.length; i++) {
      const handle = toRelease[i]!;
      if (handle !== 0) {
        runtime.releaseHostedView(handle);
      }
    }
  };

  const baseAdopt = session.adoptNativeView.bind(session);
  session.adoptNativeView = (nodeId: number, nativeView: unknown): number => {
    const prevHandle = activeHandleByNode.get(nodeId);
    const nextHandle = baseAdopt(nodeId, nativeView);
    if (prevHandle !== undefined && prevHandle !== 0 && prevHandle !== nextHandle) {
      activeHandleByNode.delete(nodeId);
      retiredHandles.push(prevHandle);
    }
    if (nextHandle !== 0) {
      activeHandleByNode.set(nodeId, nextHandle);
    }
    return nextHandle;
  };

  const baseDestroyNode = session.destroyNode.bind(session);
  session.destroyNode = (nodeId: number): void => {
    const prevHandle = activeHandleByNode.get(nodeId);
    if (prevHandle !== undefined) {
      activeHandleByNode.delete(nodeId);
      if (prevHandle !== 0) {
        retiredHandles.push(prevHandle);
      }
    }
    baseDestroyNode(nodeId);
  };

  const baseFlush = session.flush.bind(session);
  session.flush = (): number => {
    const drained = baseFlush();
    // Release retired UIView handles only after the ring flush has applied HOST_ADOPT_VIEW(0) / DESTROY_NODE.
    if (session.pendingCommands === 0) {
      drainRetiredHandles();
    }
    return drained;
  };

  const baseDestroy = session.destroy.bind(session);
  session.destroy = (): void => {
    for (const handle of activeHandleByNode.values()) {
      if (handle !== 0) {
        retiredHandles.push(handle);
      }
    }
    activeHandleByNode.clear();
    baseDestroy();
    drainRetiredHandles();
  };
}

/**
 * Create an iOS `StandardSabSession` sharing the exact `StandardSabRing` / `StandardSabSession`
 * encoder with Android. Returns `null` when neither an explicit `transport` nor a native N-API
 * kernel addon is available.
 */
export function createIosStandardSabSession(
  runtime?: IosStandardRuntimeBridge | null,
  options: CreateIosStandardSabSessionOptions = {},
): StandardSabSession | null {
  const resolvedRuntime = runtime ?? getIosStandardRuntime();

  let transport: StandardSabFlushTransport | null = options.transport ?? null;
  if (transport === null) {
    let addon = getNativeStandardKernelAddon();
    if (addon === null && resolvedRuntime && typeof resolvedRuntime.installNapiBindings === 'function') {
      try {
        resolvedRuntime.installNapiBindings();
      } catch {
        // Ignore when native addon is unavailable (e.g. headless host).
      }
      addon = getNativeStandardKernelAddon();
    }
    if (addon === null) {
      return null;
    }
    transport = new NapiStandardSabTransport(addon, true);
  }

  if (resolvedRuntime) {
    if (typeof resolvedRuntime.hasBackend === 'function') {
      try {
        if (!resolvedRuntime.hasBackend(options.backendId ?? BACKEND_STANDARD)) {
          return null;
        }
      } catch {
        // Ignore mock errors from optional hasBackend.
      }
    }
    if (getActiveWireRegistry() === null) {
      syncIosWireRegistry(resolvedRuntime);
    }
  }

  const provider = resolvedRuntime ? wrapIosRuntimeAsProvider(resolvedRuntime) : null;
  const session = new StandardSabSession({
    transport,
    provider,
    backendId: options.backendId ?? BACKEND_STANDARD,
    ...(options.ring !== undefined ? { ring: options.ring } : {}),
    ...(options.capacity !== undefined ? { capacity: options.capacity } : {}),
    ...(options.slabCapacity !== undefined ? { slabCapacity: options.slabCapacity } : {}),
  });

  if (resolvedRuntime) {
    wireHostedHandleRelease(session, resolvedRuntime);
    sessionRuntimeMap.set(session, resolvedRuntime);
  }

  iosSessions.add(session);
  if (options.install !== false) {
    installIosStandardSabSession(session);
  }
  return session;
}

/** Flush all queued commands on the active iOS Standard SAB session. */
export function flushIosStandardSab(): number {
  return activeIosStandardSabSession ? activeIosStandardSabSession.flush() : 0;
}

/**
 * Mount a pure-compat view subtree onto `NsIosRuntime.shared` using the zero-Mason
 * `StandardSabSession` ring buffer (`BACKEND_STANDARD = 1`), lazy `view.ios` materialization,
 * and `HOST_ADOPT_VIEW` (`0x66`) hosting for custom `UIView` plugins.
 */
export function mountIosStandardRoot(
  root: ViewBase,
  runtime: IosStandardRuntimeBridge,
  options: MountIosStandardRootOptions = {},
): unknown {
  if (options.viewController !== undefined) {
    runtime.attachRootContainer(options.viewController);
  }
  installNativeViewBridge(createIosNativeViewBridge(runtime, options.viewController));

  const session =
    activeIosStandardSabSession !== null &&
    (sessionRuntimeMap.get(activeIosStandardSabSession) === runtime ||
      !sessionRuntimeMap.has(activeIosStandardSabSession))
      ? activeIosStandardSabSession
      : createIosStandardSabSession(runtime);

  if (session !== null) {
    if (getActiveWireRegistry() === null) {
      syncIosWireRegistry(runtime);
    }
    session.beginBatch();
    try {
      root._setupUI(null);
      if (root._sabNodeId !== 0) {
        session.setRoot(root._sabNodeId);
      }
    } finally {
      session.endBatch(true);
    }
    if (root._sabNodeId !== 0) {
      runtime.setRootNodeId(root._sabNodeId);
    }
    root.onLoaded();
    return root._nativeView;
  }

  root._setupUI(null);
  if (typeof runtime.setLegacyRootView === 'function' && root._nativeView !== undefined) {
    runtime.setLegacyRootView(root._nativeView);
  }
  root.onLoaded();
  return root._nativeView;
}
