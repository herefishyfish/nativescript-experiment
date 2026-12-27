import type { JSX } from 'solid-js';
import { Application } from '@nativescript/core';
import {
  WidgetOpcode,
  getActiveWireRegistry,
  getDefaultLayoutBackendId,
  setDefaultLayoutBackend,
  syncWireRegistry,
  type LayoutBackendSpec,
} from '@nativescript/core/ns-kernel';
import {
  DEFAULT_TAG_OPCODES,
  attachActivityRootContainer,
  logVerify,
  readRegisteredBackendNames,
  resolveAndroidRuntime,
  type AndroidRuntimeBridge,
} from '@ns-experiment/host';
import {
  VERIFY_TAG,
  createComponent,
  createNsSolidHostContext,
  type CreateNsSolidHostContextOptions,
  type NsSolidHostContext,
} from '@ns-experiment/solid';

export * from '@ns-experiment/solid';

const registeredElements = new Map<string, () => unknown>();
const registeredCustomTags: Record<string, number> = {};

function toKebabCase(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function inferElementOpcode(name: string, resolverOrOpcode?: (() => unknown) | number): number {
  if (typeof resolverOrOpcode === 'number') {
    return resolverOrOpcode & 0xff;
  }
  const direct = DEFAULT_TAG_OPCODES[name] ?? DEFAULT_TAG_OPCODES[name.toLowerCase()];
  if (direct !== undefined) {
    return direct;
  }
  if (typeof resolverOrOpcode === 'function') {
    try {
      const resolved = resolverOrOpcode() as { opcode?: number; widgetOpcode?: number } | null | undefined;
      if (typeof resolved?.opcode === 'number') return resolved.opcode & 0xff;
      if (typeof resolved?.widgetOpcode === 'number') return resolved.widgetOpcode & 0xff;
    } catch {
      // Ignore resolver errors when inferring opcode.
    }
  }
  return WidgetOpcode.VIEW;
}

/**
 * Registers a custom native element tag for SolidJS universal JSX rendering.
 */
export function registerElement(
  elementName: string,
  resolver?: (() => unknown) | number,
): void {
  const name = String(elementName ?? '').trim();
  if (!name) return;
  const lower = name.toLowerCase();
  const kebab = toKebabCase(name);
  if (typeof resolver === 'function') {
    registeredElements.set(name, resolver);
    registeredElements.set(lower, resolver);
    registeredElements.set(kebab, resolver);
  }
  const opcode = inferElementOpcode(name, resolver);
  registeredCustomTags[name] = opcode;
  registeredCustomTags[lower] = opcode;
  registeredCustomTags[kebab] = opcode;
}

export function getRegisteredElementResolver(elementName: string): (() => unknown) | undefined {
  return (
    registeredElements.get(elementName) ??
    registeredElements.get(elementName.toLowerCase()) ??
    registeredElements.get(toKebabCase(elementName))
  );
}

export function getRegisteredElementOpcode(elementName: string): number | undefined {
  return (
    registeredCustomTags[elementName] ??
    registeredCustomTags[elementName.toLowerCase()] ??
    registeredCustomTags[toKebabCase(elementName)] ??
    DEFAULT_TAG_OPCODES[elementName] ??
    DEFAULT_TAG_OPCODES[elementName.toLowerCase()]
  );
}

export type SolidContainerTag = string | number;

const APP_START_TAG = '__ns_solid_start__';
const mountedHosts = new Map<SolidContainerTag, NsSolidHostContext>();

let activeStartHost: NsSolidHostContext | null = null;
let pendingRootComponent: (() => JSX.Element) | undefined;
let pendingStartOptions: StartSolidOptions | undefined;
let startListenersRegistered = false;
let mountedActivityRef: unknown = null;

function resolveRuntimeFromActivity(ctx: unknown): AndroidRuntimeBridge | null {
  const g = globalThis as unknown as {
    org?: {
      nativescript?: {
        experiment?: {
          NsAndroidRuntime?: { getInstance(context: unknown): AndroidRuntimeBridge };
        };
      };
    };
  };
  const factory = g.org?.nativescript?.experiment?.NsAndroidRuntime;
  if (!factory || !ctx) return null;
  const appCtx =
    typeof (ctx as { getApplicationContext?: () => unknown }).getApplicationContext === 'function'
      ? (ctx as { getApplicationContext: () => unknown }).getApplicationContext()
      : ctx;
  return factory.getInstance(appCtx);
}

export interface StartSolidOptions extends CreateNsSolidHostContextOptions {
  readonly backend?: LayoutBackendSpec | undefined;
  readonly headless?: boolean | undefined;
  readonly activity?: unknown;
}

function mountStartedSolidApp(
  RootComponent: () => JSX.Element,
  options: StartSolidOptions,
  activity?: unknown,
): NsSolidHostContext {
  const existing = mountedHosts.get(APP_START_TAG);
  if (existing && (!activity || activity === mountedActivityRef)) {
    existing.mount(() => createComponent(RootComponent, {}));
    activeStartHost = existing;
    return existing;
  }
  if (existing) {
    existing.destroy();
    mountedHosts.delete(APP_START_TAG);
  }

  let androidRuntime = options.androidRuntime ?? null;
  if (!androidRuntime && activity) {
    androidRuntime = resolveRuntimeFromActivity(activity);
  }
  if (!androidRuntime) {
    androidRuntime = resolveAndroidRuntime(null);
  }

  const backendSpec = options.backend ?? 'standard';
  if (backendSpec !== undefined) {
    setDefaultLayoutBackend(backendSpec, androidRuntime);
  }

  if (androidRuntime) {
    if (activity) {
      attachActivityRootContainer(androidRuntime, activity);
      mountedActivityRef = activity;
    }
    const napiOk = androidRuntime.installNapiBindings();
    if (getActiveWireRegistry() === null) {
      syncWireRegistry();
    }
    const defaultBackendId = androidRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    const backends = readRegisteredBackendNames(androidRuntime);
    logVerify(
      VERIFY_TAG,
      `DROPIN_START napi_installed=${napiOk} backends=[${backends.join(',')}] defaultBackend=${defaultBackendId}`,
    );
  } else if (getActiveWireRegistry() === null) {
    syncWireRegistry();
  }

  const hostContext = createNsSolidHostContext({
    ...options,
    backend: undefined,
    androidRuntime,
    customTags: {
      ...registeredCustomTags,
      ...(options.customTags ?? {}),
    },
  });

  hostContext.mount(() => createComponent(RootComponent, {}));
  mountedHosts.set(APP_START_TAG, hostContext);
  activeStartHost = hostContext;

  if (androidRuntime) {
    const rect = hostContext.getRect(hostContext.root.id);
    logVerify(
      VERIFY_TAG,
      `DROPIN_MOUNT root=${Math.round(rect.width)}x${Math.round(rect.height)} nodes=${hostContext.getActiveNodeCount()} drained=${hostContext.totalFlushed} napi_ui=${hostContext.isNativeNapiBackend}`,
    );
  }
  return hostContext;
}

function ensureSolidStartLifecycleListeners(): void {
  if (startListenersRegistered) return;
  startListenersRegistered = true;

  Application.on('activityCreated', (args) => {
    const ev = args as { android?: unknown; activity?: unknown };
    const act = ev.android ?? ev.activity;
    if (!act || !pendingRootComponent) return;
    try {
      mountStartedSolidApp(pendingRootComponent, pendingStartOptions ?? {}, act);
    } catch (err) {
      logVerify(
        VERIFY_TAG,
        `FAIL dropin_start ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
        true,
      );
      throw err;
    }
  });

  Application.on('activityBackPressed', (args) => {
    const ev = args as { cancel?: boolean };
    if (activeStartHost?.triggerBack()) {
      ev.cancel = true;
    }
  });

  Application.on('activityDestroyed', (args) => {
    const ev = args as { android?: unknown; activity?: unknown };
    const act = ev.android ?? ev.activity;
    if (act && act === mountedActivityRef) {
      const existing = mountedHosts.get(APP_START_TAG);
      if (existing) {
        existing.destroy();
        mountedHosts.delete(APP_START_TAG);
      }
      if (activeStartHost === existing) {
        activeStartHost = null;
      }
      mountedActivityRef = null;
    }
  });
}

/**
 * Starts a SolidJS universal root component on NativeScript via the shared
 * `@nativescript/core/ns-kernel` SAB kernel + wire registry.
 */
export function start(
  RootComponent: () => JSX.Element,
  options: StartSolidOptions = {},
): NsSolidHostContext | null {
  pendingRootComponent = RootComponent;
  pendingStartOptions = options;
  ensureSolidStartLifecycleListeners();

  if (options.androidRuntime || options.headless) {
    return mountStartedSolidApp(RootComponent, options, options.activity);
  }

  const startActivity =
    options.activity ??
    (Application.android as { startActivity?: unknown } | undefined)?.startActivity;
  if (startActivity) {
    return mountStartedSolidApp(RootComponent, options, startActivity);
  }

  return null;
}

export function unmount(containerTag: SolidContainerTag = APP_START_TAG): boolean {
  const existing = mountedHosts.get(containerTag);
  if (!existing) {
    return false;
  }
  mountedHosts.delete(containerTag);
  if (activeStartHost === existing) {
    activeStartHost = null;
  }
  existing.destroy();
  return true;
}
